'use strict';
require('dotenv').config();
require('dotenv').config({path:'.env.google',quiet:true});
const {OAuth2Client}=require('google-auth-library');
const express=require('express');
const session=require('express-session');
const helmet=require('helmet');
const rateLimit=require('express-rate-limit');
const mysql=require('mysql2/promise');
const bcrypt=require('bcrypt');
const multer=require('multer');
const nodemailer=require('nodemailer');
const fs=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const {CATEGORY,LOCATIONS,err,clean,validateReport,newRef,token,hash,detectImage,csvCell}=require('./lib');

const production=process.env.NODE_ENV==='production';
if(!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32)throw new Error('SESSION_SECRET must be at least 32 characters. Configure .env.');
if(production&&!/^https:\/\//.test(process.env.APP_URL||''))throw new Error('Production APP_URL must use HTTPS.');
const pool=mysql.createPool({host:process.env.MYSQL_HOST||'127.0.0.1',port:Number(process.env.MYSQL_PORT||3306),user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,database:process.env.MYSQL_DATABASE,waitForConnections:true,connectionLimit:10,dateStrings:true,timezone:'Z',serverPublicKey: process.env.MYSQL_HOST === 'database' && require('fs').existsSync(require('path').join(process.cwd(),'certs/mysql-public-key.pem')) ? require('fs').readFileSync(require('path').join(process.cwd(),'certs/mysql-public-key.pem'),'utf8') : undefined, ssl:process.env.MYSQL_SSL==='true'?{rejectUnauthorized:true}:undefined});
pool.on('connection',connection=>connection.query("SET time_zone = '+00:00'"));
const app=express();

const googleClient = new OAuth2Client(
 process.env.GOOGLE_CLIENT_ID,
 process.env.GOOGLE_CLIENT_SECRET,
 process.env.GOOGLE_CALLBACK_URL
);
const universityDomain = 'veltech.edu.in';

if(process.env.TRUST_PROXY==='true')app.set('trust proxy',1);
app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'",'https://fonts.googleapis.com'],fontSrc:["'self'",'https://fonts.gstatic.com'],imgSrc:["'self'",'data:','blob:'],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],upgradeInsecureRequests:production?[]:null}}}));
app.use(express.json({limit:'50kb'}));
app.use(express.urlencoded({extended:false,limit:'50kb'}));
class MySQLSessionStore extends session.Store {
 get(sid,cb){pool.query('SELECT sess FROM sessions WHERE sid=? AND expires_at>UTC_TIMESTAMP()',[sid]).then(([r])=>cb(null,r.length?(typeof r[0].sess==='string'?JSON.parse(r[0].sess):r[0].sess):null)).catch(cb)}
 set(sid,s,cb){const expiry=new Date(s.cookie.expires||Date.now()+86400000).toISOString().slice(0,19).replace('T',' ');pool.query('INSERT INTO sessions(sid,sess,expires_at) VALUES(?,?,?) ON DUPLICATE KEY UPDATE sess=VALUES(sess),expires_at=VALUES(expires_at)',[sid,JSON.stringify(s),expiry]).then(()=>cb?.()).catch(e=>cb?.(e))}
 destroy(sid,cb){pool.query('DELETE FROM sessions WHERE sid=?',[sid]).then(()=>cb?.()).catch(e=>cb?.(e))}
 touch(sid,s,cb){const expiry=new Date(s.cookie.expires||Date.now()+86400000).toISOString().slice(0,19).replace('T',' ');pool.query('UPDATE sessions SET expires_at=? WHERE sid=?',[expiry,sid]).then(()=>cb?.()).catch(e=>cb?.(e))}
}
app.use(session({name:'vtlf.sid',store:new MySQLSessionStore(),secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,rolling:true,cookie:{httpOnly:true,secure:production,sameSite:'lax',maxAge:8*60*60*1000,path:'/'}}));
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const auth=(req,res,next)=>{
 if(!req.session.user)return next(err('Sign in to continue.',401));
 pool.query('SELECT id,registration_no,full_name,role,active FROM users WHERE id=?',[req.session.user.id]).then(([rows])=>{
  const u=rows[0];if(!u||!u.active){req.session.destroy(()=>{});return next(err('Account inactive. Contact campus security.',401));}
  req.session.user={id:u.id,registration_no:u.registration_no,full_name:u.full_name,role:u.role};next();
 }).catch(next);
};
const staff=(req,res,next)=>req.session.user?.role==='staff'?next():next(err('Campus security staff access required.',403));
const csrf=(req,res,next)=>{
 if(['GET','HEAD','OPTIONS'].includes(req.method))return next();
 if(!req.session.csrf||req.get('X-CSRF-Token')!==req.session.csrf)return next(err('Security token expired. Refresh the page and retry.',403));
 next();
};
app.use('/api',csrf);
const loginLimiter=rateLimit({windowMs:15*60*1000,limit:500,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many attempts. Try again later.'}});
const registrationLimiter=rateLimit({windowMs:60*60*1000,limit:500,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many registration attempts. Try again later.'}});
const recoveryLimiter=rateLimit({windowMs:60*60*1000,limit:5,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many requests. Try later.'}});
const reportLimiter=rateLimit({windowMs:60*60*1000,limit:20,standardHeaders:'draft-7',legacyHeaders:false,keyGenerator:req=>`user-${req.session.user.id}`,message:{error:'Report submission limit reached. Try again later.'}});
const directLimiter=rateLimit({windowMs:60*1000,limit:25,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many messages or updates. Try again shortly.'}});
const claimLimiter=rateLimit({windowMs:60*60*1000,limit:15,standardHeaders:'draft-7',legacyHeaders:false,keyGenerator:req=>`user-${req.session.user.id}`,message:{error:'Claim submission limit reached. Try again later.'}});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:32,fieldSize:3000},fileFilter:(req,file,cb)=>['image/jpeg','image/png','image/webp'].includes(file.mimetype)?cb(null,true):cb(err('Only JPG, PNG or WebP images are allowed.'))}).single('photo');
const uploadMiddleware=(req,res,next)=>upload(req,res,e=>e?next(e):next());
const uploadsDir=path.resolve(__dirname,'uploads');
function preparePhoto(file) {
 if (!file) return null;
 const mime = detectImage(file.buffer);
 if (!mime || mime !== file.mimetype) throw err('Image content does not match JPG, PNG or WebP.');
 return { filename: 'db-' + crypto.randomUUID(), mime, bytes: file.buffer };
}

async function storePhoto(conn, reportId, bytes) {
 const partSize = 512 * 1024;
 for (let offset = 0; offset < bytes.length; offset += partSize) {
  await conn.execute(
   'INSERT INTO report_photo_chunks (report_id, part_no, data) VALUES (?, ?, ?)',
   [reportId, offset / partSize, bytes.subarray(offset, offset + partSize)]
  );
 }
}
async function unlinkPhoto(filename){if(filename)await fs.unlink(path.join(uploadsDir,path.basename(filename))).catch(()=>{});}
async function notify(db,userId,body,target){await db.query('INSERT INTO notifications(user_id,body,target_path) VALUES(?,?,?)',[userId,body,target]);}
async function audit(db,actor,action,type,id){await db.query('INSERT INTO audit_events(actor_id,action,subject_type,subject_id) VALUES(?,?,?,?)',[actor,action,type,id]);}
function publicReport(r,{owner=false,staffView=false}={}){const x={id:r.id,ref_no:r.ref_no,kind:r.kind,title:r.title,category:r.category,category_other:r.category==='Other'?r.category_other:null,incident_date:r.incident_date,incident_time:r.incident_time,location:r.location,location_other:r.location==='Other'?r.location_other:null,description:r.description,status:r.status,has_photo:!!r.image_path,photo_url:r.image_path?`/api/reports/${r.id}/photo`:null,created_at:r.created_at,updated_at:r.updated_at};if(owner||staffView){x.custody=r.custody;x.desk_location=r.desk_location;x.desk_confirmed=!!r.desk_confirmed_at;x.staff_note=r.staff_note;x.approved_claim_id=r.approved_claim_id;}if(staffView||owner){x.private_detail=r.private_detail;}return x;}
function publicClaim(c,{staffView=false}={}){const x={id:c.id,ref_no:c.ref_no,return_method:c.return_method||null,found_report_id:c.found_report_id,found_title:c.found_title,found_ref:c.found_ref,linked_lost_report_id:c.linked_lost_report_id,status:c.status,evidence:c.evidence,created_at:c.created_at,updated_at:c.updated_at,pickup_instructions:c.pickup_instructions,desk_location:c.desk_location,desk_confirmed:!!c.desk_confirmed_at};if(staffView){x.claimant_id=c.claimant_id;x.claimant_name=c.claimant_name;x.claimant_registration=c.claimant_registration;x.finder_name=c.finder_name;x.found_private_detail=c.found_private_detail;x.lost_private_detail=c.lost_private_detail;}return x;}
async function getReport(id){const [rows]=await pool.query('SELECT * FROM reports WHERE id=?',[id]);if(!rows[0])throw err('Report not found.',404);return rows[0];}
async function visibleReport(req,id){const r=await getReport(id);if(r.status!=='published'&&r.status!=='returned'&&r.owner_id!==req.session.user.id&&req.session.user.role!=='staff')throw err('Report not found.',404);return r;}
const claimSelect=`SELECT c.*,r.title AS found_title,r.ref_no AS found_ref,r.desk_location,r.desk_confirmed_at,r.custody, r.owner_id AS finder_id,r.private_detail AS found_private_detail,u.full_name AS claimant_name,u.registration_no AS claimant_registration,fo.full_name AS finder_name,lr.private_detail AS lost_private_detail FROM claims c JOIN reports r ON r.id=c.found_report_id JOIN users u ON u.id=c.claimant_id JOIN users fo ON fo.id=r.owner_id LEFT JOIN reports lr ON lr.id=c.linked_lost_report_id`;
async function getClaim(req,id){const [rows]=await pool.query(`${claimSelect} WHERE c.id=?`,[id]);if(!rows[0]||(rows[0].claimant_id!==req.session.user.id&&req.session.user.role!=='staff'))throw err('Claim not found.',404);return rows[0];}
const contact=clean(process.env.SUPPORT_EMAIL||'',190);
const config={support_email:contact,desk_name:process.env.SECURITY_DESK_NAME||'Campus Security Office (configure before launch)',pickup_instructions:process.env.PICKUP_INSTRUCTIONS||'Bring your university ID and the claim reference.',retention_days:Number(process.env.DATA_RETENTION_DAYS||365),terms_effective_date:process.env.TERMS_EFFECTIVE_DATE||'2026-11-20',campus_image_url:/^\/assets\/[a-zA-Z0-9_./-]+$/.test(process.env.CAMPUS_IMAGE_URL||'')&&!process.env.CAMPUS_IMAGE_URL.includes('..')?process.env.CAMPUS_IMAGE_URL:null};

app.get('/api/session',wrap(async(req,res)=>{if(!req.session.csrf)req.session.csrf=token();res.set('Cache-Control','no-store');res.json({user:req.session.user||null,csrf:req.session.csrf,config,categories:CATEGORY,locations:LOCATIONS});}));

app.get('/auth/google', loginLimiter, wrap(async(req,res)=>{
 if(!process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_CALLBACK_URL){
  return res.status(503).send('Google login is not configured.');
 }

 const state = crypto.randomBytes(32).toString('hex');
 const nonce = crypto.randomBytes(32).toString('hex');

 req.session.googleOAuth = {
  state, nonce, createdAt: Date.now()
 };

 const url = googleClient.generateAuthUrl({
  access_type: 'online',
  scope: ['openid','email','profile'],
  prompt: 'select_account',
  hd: universityDomain,
  state,
  nonce
 });

 await new Promise((resolve,reject)=>
  req.session.save(e=>e?reject(e):resolve())
 );

 res.redirect(url);
}));

app.get('/auth/google/callback', loginLimiter, wrap(async(req,res)=>{
 res.set('Cache-Control','no-store');

 const pending = req.session.googleOAuth;
 delete req.session.googleOAuth;

 await new Promise((resolve,reject)=>
  req.session.save(e=>e?reject(e):resolve())
 );

 if(!pending ||
    Date.now()-pending.createdAt>600000 ||
    typeof req.query.state!=='string' ||
    req.query.state!==pending.state ||
    typeof req.query.code!=='string'){
  return res.status(400).send('Invalid or expired Google login. Please try again.');
 }

 try {
  const {tokens}=await googleClient.getToken(req.query.code);

  const ticket=await googleClient.verifyIdToken({
   idToken:tokens.id_token,
   audience:process.env.GOOGLE_CLIENT_ID
  });

  const profile=ticket.getPayload();
  const email=String(profile?.email||'').toLowerCase();

  if(!profile ||
     profile.nonce!==pending.nonce ||
     profile.email_verified!==true ||
     profile.hd!==universityDomain ||
     !email.endsWith('@'+universityDomain)){
   return res.status(403).send('Only verified Vel Tech university accounts are allowed.');
  }

  const [rows]=await pool.execute(
   'SELECT id,registration_no,full_name,role,active,google_sub FROM users WHERE LOWER(email)=? LIMIT 2',
   [email]
  );

  if(rows.length===0){
   if(!/^vtu[0-9]+@veltech[.]edu[.]in$/.test(email)){
    return res.status(403).send('Only official student accounts can register.');
   }

   if(typeof profile.sub!=='string' || !profile.sub ||
      profile.sub.length>255){
    return res.status(403).send('Invalid Google identity.');
   }

   await new Promise((resolve,reject)=>
    req.session.regenerate(e=>e?reject(e):resolve())
   );

   req.session.googleRegistration={
    email:email,
    full_name:(
     String(profile.name||'')
     .replace(/\s*,?\s*[A-Z][A-Z0-9 &.-]*\s*\(\d{4}\)\s*Vel\s*Tech\s*,?\s*Chennai\s*$/i,'')
     .trim()
     .slice(0,120)
     ||email.split('@')[0]
    ),
    google_sub:profile.sub,
    createdAt:Date.now()
   };

   req.session.csrf=token();

   await new Promise((resolve,reject)=>
    req.session.save(e=>e?reject(e):resolve())
   );

   return res.redirect('/complete-registration');
  }

  if(rows.length!==1 || !rows[0].active){
   return res.status(403).send('Account not authorized. Contact campus security.');
  }

  const user=rows[0];

  if(user.role==='student' && !/^vtu[0-9]+@veltech[.]edu[.]in$/.test(email)){
   return res.status(403).send('Use your official student email.');
  }

  if(!['student','staff'].includes(user.role)){
   return res.status(403).send('Account role not authorized.');
  }

  const googleSub=profile.sub;

  if(typeof googleSub!=='string' || !googleSub || googleSub.length>255){
   return res.status(403).send('Invalid Google identity.');
  }

  if(user.google_sub && user.google_sub!==googleSub){
   return res.status(403).send('Google account does not match the linked identity.');
  }

  try {
   await pool.execute(
    'UPDATE users SET google_sub=? WHERE id=? AND google_sub IS NULL AND active=1',
    [googleSub,user.id]
   );
  } catch(e){
   if(e.code==='ER_DUP_ENTRY'){
    return res.status(403).send('Google account is already linked.');
   }
   throw e;
  }

  const [linked]=await pool.execute(
   'SELECT google_sub,active FROM users WHERE id=?',
   [user.id]
  );

  if(!linked[0]?.active || linked[0].google_sub!==googleSub){
   return res.status(403).send('Google account linking failed.');
  }

  await new Promise((resolve,reject)=>
   req.session.regenerate(e=>e?reject(e):resolve())
  );

  req.session.user={
   id:user.id,
   registration_no:user.registration_no,
   full_name:user.full_name,
   role:user.role
  };

  req.session.csrf=token();

  await new Promise((resolve,reject)=>
   req.session.save(e=>e?reject(e):resolve())
  );

  res.redirect('/app/dashboard');

 } catch(e){
  console.error('Google authentication failed.');
  res.status(500).send('Google login failed. Please try again.');
 }
}));


app.get('/api/google-registration',wrap(async(req,res)=>{
 res.set('Cache-Control','no-store');
 const pending=req.session.googleRegistration;

 if(!pending || Date.now()-pending.createdAt>600000){
  throw err('Registration expired. Sign in with Google again.',401);
 }

 res.json({
  email:pending.email,
  full_name:pending.full_name
 });
}));

app.post('/api/google-registration',registrationLimiter,wrap(async(req,res)=>{
 const pending=req.session.googleRegistration;

 if(!pending || Date.now()-pending.createdAt>600000){
  throw err('Registration expired. Sign in with Google again.',401);
 }

 const password=req.body.password;
 const confirm=req.body.confirm;
 const registrationNo=String(req.body.registration_no||'').trim().toUpperCase();
 const registrationConfirm=String(req.body.registration_no_confirm||'').trim().toUpperCase();

 if(!/^[0-9]{2}[A-Z]{4}[0-9]{4}$/.test(registrationNo)){
  throw err('Use 2 digits, 4 letters and 4 digits for your registration number.');
 }

 if(registrationNo!==registrationConfirm){
  throw err('Registration numbers do not match.');
 }

 if(typeof password!=='string' ||
    password.length<12 ||
    Buffer.byteLength(password,'utf8')>72){
  throw err('Use a password of at least 12 characters and at most 72 bytes.');
 }

 if(password!==confirm){
  throw err('Passwords do not match.');
 }

 const email=pending.email;

 if(!/^vtu[0-9]+@veltech[.]edu[.]in$/.test(email)){
  throw err('Only official student accounts are allowed.',403);
 }

 const reg=registrationNo;
 const name=pending.full_name||reg;
 const passwordHash=await bcrypt.hash(password,12);

 const [existing]=await pool.execute(
  'SELECT id FROM users WHERE LOWER(email)=? OR google_sub=? OR registration_no=?',
  [email,pending.google_sub,reg]
 );

 if(existing.length){
  throw err('Account already exists. Please sign in again.',409);
 }

 let result;

 try{
  [result]=await pool.execute(
   "INSERT INTO users(registration_no,full_name,email,role,password_hash,active,google_sub) VALUES(?,?,?,'student',?,1,?)",
   [reg,name,email,passwordHash,pending.google_sub]
  );
 }catch(e){
  if(e.code==='ER_DUP_ENTRY'){
   throw err('Account already exists. Please sign in again.',409);
  }
  throw e;
 }

 await new Promise((resolve,reject)=>
  req.session.regenerate(e=>e?reject(e):resolve())
 );

 req.session.user={
  id:result.insertId,
  registration_no:reg,
  full_name:name,
  role:'student'
 };

 req.session.csrf=token();

 await new Promise((resolve,reject)=>
  req.session.save(e=>e?reject(e):resolve())
 );

 res.status(201).json({
  user:req.session.user,
  csrf:req.session.csrf
 });
}));

app.post('/api/login', loginLimiter, wrap(async(req,res)=>{
 const identity=String(req.body.registration_no||'').trim();
 const pass=req.body.password;

 if(!identity || identity.length>190 ||
    typeof pass!=='string' || pass.length>200){
  throw err('Invalid login credentials.',401);
 }

 let rows;

 if(identity.includes('@') || identity.length>50){
  throw err('Enter your registration number and portal password.',401);
 }

 [rows]=await pool.execute(
  'SELECT id,registration_no,full_name,role,password_hash,active FROM users WHERE registration_no=? LIMIT 2',
  [identity]
 );

 const user=rows[0];

 const valid=rows.length===1 &&
  user?.active && user.password_hash
  ? await bcrypt.compare(pass,user.password_hash)
  : false;

 if(!valid){
  throw err('Invalid login credentials.',401);
 }

 await new Promise((resolve,reject)=>
  req.session.regenerate(e=>e?reject(e):resolve())
 );

 req.session.user={
  id:user.id,
  registration_no:user.registration_no,
  full_name:user.full_name,
  role:user.role
 };

 req.session.csrf=token();

 await new Promise((resolve,reject)=>
  req.session.save(e=>e?reject(e):resolve())
 );

 res.json({
  user:req.session.user,
  csrf:req.session.csrf
 });
}));

app.post('/api/logout',auth,wrap(async(req,res)=>{await new Promise((resolve,reject)=>req.session.destroy(e=>e?reject(e):resolve()));res.clearCookie('vtlf.sid',{path:'/'});res.json({ok:true});}));
async function sendReset(to,subject,link){if(!process.env.SMTP_HOST||!process.env.MAIL_FROM||!to)return false;const transport=nodemailer.createTransport({host:process.env.SMTP_HOST,port:Number(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}:undefined});await transport.sendMail({from:process.env.MAIL_FROM,to,subject,text:`Open this single-use link within 30 minutes:\n\n${link}\n\nIf you did not request this, ignore it.`});return true;}
app.post('/api/recovery',recoveryLimiter,wrap(async(req,res)=>{const reg=clean(req.body.registration_no,50);if(reg&&process.env.SMTP_HOST&&process.env.MAIL_FROM){const [r]=await pool.query('SELECT id,email FROM users WHERE registration_no=? AND active=1',[reg]);if(r[0]?.email){const t=token();await pool.query("INSERT INTO password_tokens(user_id,token_hash,kind,expires_at) VALUES(?,?,'reset',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 30 MINUTE))",[r[0].id,hash(t)]);await sendReset(r[0].email,'Campus Lost & Found: reset portal password',`${process.env.APP_URL}/reset?token=${t}`);}}res.json({message:'If your account has an approved email address and recovery is enabled, a reset link will arrive. Otherwise contact campus security using the support information below.'});}));
app.post('/api/password-token',recoveryLimiter,wrap(async(req,res)=>{const t=clean(req.body.token,128),password=req.body.password;if(!/^[0-9a-f]{64}$/.test(t)||typeof password!=='string'||password.length<12||password.length>72)throw err('Use a valid link and a password of 12 to 72 characters.');const conn=await pool.getConnection();try{await conn.beginTransaction();const [rr]=await conn.query('SELECT * FROM password_tokens WHERE token_hash=? AND consumed_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE',[hash(t)]);if(!rr[0])throw err('Link expired or already used.',400);const encoded=await bcrypt.hash(password,12);if(rr[0].kind==='reset'){
 const [updated]=await conn.query(
  'UPDATE users SET password_hash=? WHERE id=? AND active=1',
  [encoded,rr[0].user_id]
 );
 if(updated.affectedRows!==1){
  throw err('Account disabled. Contact campus security.',403);
 }
}else if(rr[0].kind==='activate'){
 const [activated]=await conn.query(
  'UPDATE users SET password_hash=?,active=1 WHERE id=? AND active=0 AND password_hash IS NULL AND google_sub IS NULL',
  [encoded,rr[0].user_id]
 );
 if(activated.affectedRows!==1){
  throw err('Account cannot be activated. Contact campus security.',403);
 }
}else{
 throw err('Invalid password token.',400);
}await conn.query('UPDATE password_tokens SET consumed_at=UTC_TIMESTAMP() WHERE id=?',[rr[0].id]);await conn.query('DELETE FROM password_tokens WHERE user_id=? AND consumed_at IS NULL',[rr[0].user_id]);await audit(conn,rr[0].user_id,rr[0].kind==='activate'?'account_activated':'password_reset','user',rr[0].user_id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));

app.get('/api/reports',auth,wrap(async(req,res)=>{const conditions=["r.status='published'"],params=[];if(['lost','found'].includes(req.query.kind)){conditions.push('r.kind=?');params.push(req.query.kind)}if(CATEGORY.includes(req.query.category)){conditions.push('r.category=?');params.push(req.query.category)}if(LOCATIONS.includes(req.query.location)){conditions.push('r.location=?');params.push(req.query.location)}if(/^\d{4}-\d{2}-\d{2}$/.test(req.query.from||'')){conditions.push('r.incident_date>=?');params.push(req.query.from)}if(/^\d{4}-\d{2}-\d{2}$/.test(req.query.to||'')){conditions.push('r.incident_date<=?');params.push(req.query.to)}const keyword=clean(req.query.q,100);if(keyword){const like='%'+keyword.replace(/[!%_]/g,'!$&')+'%';conditions.push("(r.title LIKE ? ESCAPE '!' OR r.description LIKE ? ESCAPE '!' OR r.ref_no LIKE ? ESCAPE '!')");params.push(like,like,like)}const limit=Math.min(Math.max(Number(req.query.limit)||30,1),60);const page=Math.min(Math.max(Number(req.query.page)||1,1),1000);const [rows]=await pool.query(`SELECT r.* FROM reports r WHERE ${conditions.join(' AND ')} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,[...params,limit,(page-1)*limit]);res.json({items:rows.map(r=>publicReport(r)),page,has_more:rows.length===limit});}));
app.get('/api/my/reports',auth,wrap(async(req,res)=>{const [rows]=await pool.query('SELECT * FROM reports WHERE owner_id=? ORDER BY created_at DESC',[req.session.user.id]);res.json({items:rows.map(r=>publicReport(r,{owner:true}))});}));
app.get('/api/reports/:id',auth,wrap(async(req,res)=>{const r=await visibleReport(req,req.params.id);res.json({report:publicReport(r,{owner:r.owner_id===req.session.user.id,staffView:req.session.user.role==='staff'}),is_owner:r.owner_id===req.session.user.id});}));
app.get('/api/reports/:id/photo',auth,wrap(async(req,res)=>{
 const report = await visibleReport(req,req.params.id);
 if (!report.image_path) throw err('Photo not found.',404);
 res.set('Cache-Control','private, no-store');
 res.type(report.image_mime);
 if (report.image_path.startsWith('db-')) {
  const [parts] = await pool.execute(
   'SELECT p.data FROM report_photo_chunks p JOIN reports r ON r.id=p.report_id WHERE p.report_id=? AND r.image_path=? ORDER BY p.part_no',
   [report.id,report.image_path]
  );
  if (!parts.length) throw err('Photo not found.',404);
  return res.send(Buffer.concat(parts.map(part => part.data)));
 }
 return res.sendFile(path.join(uploadsDir,path.basename(report.image_path)));
}));

app.post('/api/reports',auth,reportLimiter,uploadMiddleware,wrap(async(req,res)=>{const b=validateReport(req.body);const key=clean(req.body.idempotency_key,80);if(!/^[a-zA-Z0-9_-]{16,80}$/.test(key))throw err('Submission token missing. Refresh and try again.');const user=req.session.user.id;const conn=await pool.getConnection();let image=null;try{await conn.beginTransaction();const [old]=await conn.query('SELECT id,ref_no,status FROM reports WHERE owner_id=? AND idempotency_key=?',[user,key]);if(old[0]){await conn.commit();return res.json({id:old[0].id,ref_no:old[0].ref_no,status:old[0].status,duplicate:true});}image=preparePhoto(req.file);const ref=newRef(b.kind==='lost'?'LOST':'FOUND');const [ins]=await conn.query(`INSERT INTO reports(ref_no,owner_id,idempotency_key,kind,title,category,category_other,incident_date,incident_time,location,location_other,description,private_detail,image_path,image_mime,custody,desk_location) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,[ref,user,key,b.kind,b.title,b.category,b.category_other||null,b.incident_date,b.incident_time||null,b.location,b.location_other||null,b.description,b.private_detail,image?.filename||null,image?.mime||null,b.custody,b.desk_location||null]);if(image)await storePhoto(conn,ins.insertId,image.bytes);await audit(conn,user,'report_created','report',ins.insertId);if(req.body.linked_lost_id&&b.kind==='found'){const [lr]=await conn.query("SELECT id FROM reports WHERE id=? AND kind='lost' AND status IN ('published','pending_review','changes_requested')",[req.body.linked_lost_id]);if(lr[0])await conn.query('INSERT IGNORE INTO report_links(lost_report_id,found_report_id,created_by) VALUES(?,?,?)',[lr[0].id,ins.insertId,user]);}await conn.commit();res.status(201).json({id:ins.insertId,ref_no:ref,status:'pending_review'});}catch(e){await conn.rollback();if(e.code==='ER_DUP_ENTRY'){const [r]=await pool.query('SELECT id,ref_no,status FROM reports WHERE owner_id=? AND idempotency_key=?',[user,key]);if(r[0])return res.json({id:r[0].id,ref_no:r[0].ref_no,status:r[0].status,duplicate:true});}throw e;}finally{conn.release();}}));
app.patch('/api/reports/:id',auth,uploadMiddleware,wrap(async(req,res)=>{const id=req.params.id,user=req.session.user.id,conn=await pool.getConnection();let image=null,oldFile=null;try{await conn.beginTransaction();const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[id]);const r=rr[0];if(!r||r.owner_id!==user)throw err('Report not found.',404);if(!['pending_review','changes_requested'].includes(r.status))throw err('Only pending or correction-requested reports can be edited.',409);const b=validateReport({...req.body,kind:r.kind});image=preparePhoto(req.file);const remove=req.body.remove_photo==='true';if(image||remove)oldFile=r.image_path;await conn.query(`UPDATE reports SET title=?,category=?,category_other=?,incident_date=?,incident_time=?,location=?,location_other=?,description=?,private_detail=?,custody=?,desk_location=?,image_path=?,image_mime=?,status='pending_review',staff_note=NULL WHERE id=?`,[b.title,b.category,b.category_other||null,b.incident_date,b.incident_time||null,b.location,b.location_other||null,b.description,b.private_detail,b.custody,b.desk_location||null,image?.filename||(remove?null:r.image_path),image?.mime||(remove?null:r.image_mime),id]);if(image||remove){
 await conn.execute('DELETE FROM report_photo_chunks WHERE report_id=?',[id]);
 if(image)await storePhoto(conn,id,image.bytes);
}await audit(conn,user,'report_updated','report',id);await conn.commit();if(oldFile&&!oldFile.startsWith('db-'))await unlinkPhoto(oldFile);res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));
app.post('/api/reports/:id/close',auth,wrap(async(req,res)=>{const action=req.body.action;if(!['withdraw','recovered'].includes(action))throw err('Invalid closure action.');const conn=await pool.getConnection();try{await conn.beginTransaction();const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[req.params.id]);const r=rr[0];if(!r||r.owner_id!==req.session.user.id)throw err('Report not found.',404);if(r.approved_claim_id)throw err('An approved claim must be resolved by campus security.',409);if(action==='recovered'&&r.kind!=='lost')throw err('Only lost items can be marked recovered.');if(!['pending_review','changes_requested','published'].includes(r.status))throw err('This report is already closed.',409);const status=action==='withdraw'?'withdrawn':'recovered';await conn.query('UPDATE reports SET status=? WHERE id=?',[status,r.id]);await audit(conn,req.session.user.id,action==='withdraw'?'report_withdrawn':'item_recovered','report',r.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));

app.get('/api/reports/:id/matches',auth,wrap(async(req,res)=>{const r=await getReport(req.params.id);if(r.owner_id!==req.session.user.id&&req.session.user.role!=='staff')throw err('Not authorized.',403);const kind=r.kind==='lost'?'found':'lost';const [rr]=await pool.query("SELECT * FROM reports WHERE status='published' AND kind=? AND category=? AND id<>? AND owner_id<>? AND incident_date BETWEEN DATE_SUB(?,INTERVAL 14 DAY) AND DATE_ADD(?,INTERVAL 14 DAY) ORDER BY (location=?) DESC, ABS(DATEDIFF(incident_date,?)) ASC LIMIT 60",[kind,r.category,r.id,r.owner_id,r.incident_date,r.incident_date,r.location,r.incident_date]);
 const tokens=s=>new Set(String(s||'').toLowerCase().match(/[a-z0-9]{4,}/g)||[]);
 const myWords=tokens(r.title+' '+r.description);
 const ranked=rr.map(x=>{const shared=[...tokens(x.title+' '+x.description)].filter(w=>myWords.has(w));const samePlace=x.location===r.location;const days=Math.abs(Math.round((Date.parse(x.incident_date)-Date.parse(r.incident_date))/86400000));const reason=`Same category${samePlace?' and location ('+x.location+')':''}; ${days===0?'reported on the same day':`reported ${days} day${days===1?'':'s'} apart`}${shared.length?`; similar keywords: ${shared.slice(0,3).join(', ')}`:''}.`;return {report:publicReport(x),reason,score:shared.length*2+(samePlace?5:0)+Math.max(0,14-days)/14}}).sort((a,b)=>b.score-a.score).slice(0,8).map(({report,reason})=>({report,reason}));res.json({items:ranked});}));
app.post('/api/links',auth,wrap(async(req,res)=>{if(req.session.user.role!=='student')throw err('Only students can link finder reports.',403);const lostId=req.body.lost_report_id,foundId=req.body.found_report_id;const [rr]=await pool.query('SELECT id,kind,status,owner_id FROM reports WHERE id IN (?,?)',[lostId,foundId]);const lost=rr.find(x=>String(x.id)===String(lostId)),found=rr.find(x=>String(x.id)===String(foundId));if(!lost||!found||lost.kind!=='lost'||found.kind!=='found'||lost.status!=='published'||!['published'].includes(found.status)||found.owner_id!==req.session.user.id||found.approved_claim_id)throw err('Select a published lost report and your own available found report.',400);await pool.query('INSERT IGNORE INTO report_links(lost_report_id,found_report_id,created_by) VALUES(?,?,?)',[lostId,foundId,req.session.user.id]);await notify(pool,lost.owner_id,'Someone linked a found report to your lost item.',`/app/report/${lost.id}`);res.json({ok:true});}));

app.post('/api/claims',auth,claimLimiter,wrap(async(req,res)=>{if(req.session.user.role!=='student')throw err('Claims must be submitted from a student account.',403);const foundId=req.body.found_report_id,lostId=req.body.linked_lost_report_id||null,evidence=clean(req.body.evidence,2000);if(evidence.length<20||evidence.length>2000)throw err('Enter ownership proof of at least 20 characters (maximum 2,000).');const conn=await pool.getConnection();try{await conn.beginTransaction();const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[foundId]);const r=rr[0];if(!r||r.kind!=='found'||r.status!=='published'||r.approved_claim_id)throw err('This item is not open for claims.',409);if(r.owner_id===req.session.user.id)throw err('You cannot claim your own found item.');if(lostId){const [ll]=await conn.query("SELECT id FROM reports WHERE id=? AND kind='lost' AND owner_id=? AND status IN ('published','pending_review','changes_requested')",[lostId,req.session.user.id]);if(!ll[0])throw err('Select one of your own open lost reports.');}const [ins]=await conn.query('INSERT INTO claims(ref_no,found_report_id,claimant_id,linked_lost_report_id,evidence) VALUES(?,?,?,?,?)',[newRef('CLAIM'),foundId,req.session.user.id,lostId,evidence]);await audit(conn,req.session.user.id,'claim_submitted','claim',ins.insertId);await conn.commit();res.status(201).json({id:ins.insertId});}catch(e){await conn.rollback();if(e.code==='ER_DUP_ENTRY')throw err('You have already submitted a claim for this item.',409);throw e;}finally{conn.release();}}));
app.get('/api/my/claims',auth,wrap(async(req,res)=>{const [rr]=await pool.query(`${claimSelect} WHERE c.claimant_id=? ORDER BY c.created_at DESC`,[req.session.user.id]);res.json({items:rr.map(c=>publicClaim(c))});}));
app.get('/api/claims/:id',auth,wrap(async(req,res)=>{const c=await getClaim(req,req.params.id);const [msg]=await pool.query('SELECT m.id,m.message,m.created_at,u.full_name AS author_name,u.role AS author_role FROM claim_messages m JOIN users u ON u.id=m.author_id WHERE m.claim_id=? ORDER BY m.created_at ASC',[c.id]);res.json({claim:publicClaim(c,{staffView:req.session.user.role==='staff'}),messages:msg});}));
app.post('/api/claims/:id/messages',auth,wrap(async(req,res)=>{const c=await getClaim(req,req.params.id),message=clean(req.body.message,1500);if(!message||message.length>1500)throw err('Enter a message (maximum 1,500 characters).');if(!['pending','info_requested','approved','awaiting_desk','ready_for_pickup'].includes(c.status))throw err('This claim is closed.');await pool.query('INSERT INTO claim_messages(claim_id,author_id,message) VALUES(?,?,?)',[c.id,req.session.user.id,message]);if(req.session.user.role==='staff'){await notify(pool,c.claimant_id,'Campus security replied to your claim.',`/app/claim/${c.id}`);}else{await pool.query("UPDATE claims SET status='pending' WHERE id=? AND status='info_requested'",[c.id]);}res.json({ok:true});}));

// Direct returns are created only after security verifies ownership and only while the finder holds the item.
async function directAccess(conn,id,user,lock=false){
 const [rows]=await conn.query(`SELECT c.id,c.status,c.return_method,c.claimant_id,c.linked_lost_report_id,r.owner_id AS finder_id,r.id AS found_report_id,r.title,r.ref_no AS found_ref,r.status AS report_status,r.custody,r.approved_claim_id,own.full_name AS owner_name,fin.full_name AS finder_name FROM claims c JOIN reports r ON r.id=c.found_report_id JOIN users own ON own.id=c.claimant_id JOIN users fin ON fin.id=r.owner_id WHERE c.id=? ${lock?'FOR UPDATE':''}`,[id]);
 const c=rows[0];if(!c||c.return_method!=='direct'||c.approved_claim_id!==c.id||!(user.id===c.claimant_id||user.id===c.finder_id||user.role==='staff'))throw err('Direct return not found.',404);
 if(user.role==='staff'&&user.id!==c.claimant_id&&user.id!==c.finder_id&&c.status!=='direct_disputed')throw err('Staff chat access is restricted to reported disputes.',403);
 return c;
}
app.get('/api/direct',auth,wrap(async(req,res)=>{
 const [rows]=await pool.query(`SELECT c.id,c.status,r.title,r.ref_no AS found_ref,own.full_name AS owner_name,fin.full_name AS finder_name FROM claims c JOIN reports r ON r.id=c.found_report_id JOIN users own ON own.id=c.claimant_id JOIN users fin ON fin.id=r.owner_id WHERE c.return_method='direct' AND (c.claimant_id=? OR r.owner_id=?) ORDER BY c.updated_at DESC LIMIT 100`,[req.session.user.id,req.session.user.id]);
 res.set('Cache-Control','no-store');res.json({items:rows});
}));
app.get('/api/direct/:id',auth,wrap(async(req,res)=>{
 const conn=pool;const c=await directAccess(conn,req.params.id,req.session.user);
 const [rr]=await conn.query('SELECT meeting_location,meeting_at,proposed_by,accepted_by,accepted_at,owner_confirmed_at,finder_confirmed_at,dispute_reason,disputed_at FROM direct_returns WHERE claim_id=?',[c.id]);
 const [messages]=await conn.query('SELECT m.id,m.message,m.created_at,m.author_id,u.full_name AS author_name FROM direct_messages m JOIN users u ON u.id=m.author_id WHERE m.claim_id=? ORDER BY m.id DESC LIMIT 100',[c.id]);
 res.set('Cache-Control','no-store');res.json({direct:{...c,meeting:rr[0]||null},messages:messages.reverse()});
}));
app.post('/api/direct/:id/messages',auth,directLimiter,wrap(async(req,res)=>{
 const message=clean(req.body.message,1500);if(message.length<1||message.length>1500)throw err('Message must be between 1 and 1,500 characters.');
 const conn=await pool.getConnection();try{await conn.beginTransaction();const c=await directAccess(conn,req.params.id,req.session.user,true);
 if(c.status!=='direct_arranging'||req.session.user.role!=='student')throw err('Chat is not open for this claim.',409);
 await conn.query('INSERT INTO direct_messages(claim_id,author_id,message) VALUES(?,?,?)',[c.id,req.session.user.id,message]);
 await notify(conn,req.session.user.id===c.claimant_id?c.finder_id:c.claimant_id,'New message in your secure direct-return conversation.',`/app/direct/${c.id}`);
 await conn.commit();res.status(201).json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.post('/api/direct/:id/meeting',auth,directLimiter,wrap(async(req,res)=>{
 const location=clean(req.body.location,120),at=String(req.body.at||'');
 if(location.length<5||location.length>120)throw err('Enter a campus meeting location (5 to 120 characters).');
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)<Date.now()+120000||Date.parse(at)>Date.now()+30*86400000)throw err('Choose a meeting time between 2 minutes and 30 days from now.');
 const conn=await pool.getConnection();try{await conn.beginTransaction();const c=await directAccess(conn,req.params.id,req.session.user,true);
 if(c.status!=='direct_arranging'||req.session.user.role!=='student')throw err('Meeting changes are unavailable.',409);
 await conn.query('UPDATE direct_returns SET meeting_location=?,meeting_at=?,proposed_by=?,accepted_by=NULL,accepted_at=NULL,owner_confirmed_at=NULL,finder_confirmed_at=NULL WHERE claim_id=?',[location,at.replace('T',' ').replace('Z','').slice(0,19),req.session.user.id,c.id]);
 await notify(conn,req.session.user.id===c.claimant_id?c.finder_id:c.claimant_id,'A new campus meeting has been proposed. Please accept or suggest another time.',`/app/direct/${c.id}`);
 await audit(conn,req.session.user.id,'direct_meeting_proposed','claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.post('/api/direct/:id/accept',auth,directLimiter,wrap(async(req,res)=>{
 const conn=await pool.getConnection();try{await conn.beginTransaction();const c=await directAccess(conn,req.params.id,req.session.user,true);
 if(c.status!=='direct_arranging'||req.session.user.role!=='student')throw err('Meeting acceptance unavailable.',409);
 const [r]=await conn.query('SELECT * FROM direct_returns WHERE claim_id=? FOR UPDATE',[c.id]);const d=r[0];
 if(!d?.meeting_at||!d.meeting_location||d.proposed_by===req.session.user.id||d.accepted_at||Date.parse(d.meeting_at.replace(' ','T')+'Z')<Date.now())throw err('Only the other student can accept a proposed future meeting.',409);
 await conn.query('UPDATE direct_returns SET accepted_by=?,accepted_at=UTC_TIMESTAMP() WHERE claim_id=?',[req.session.user.id,c.id]);
 await notify(conn,d.proposed_by,'Your proposed direct-return meeting was accepted.',`/app/direct/${c.id}`);
 await audit(conn,req.session.user.id,'direct_meeting_accepted','claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.post('/api/direct/:id/confirm',auth,directLimiter,wrap(async(req,res)=>{
 const conn=await pool.getConnection();try{await conn.beginTransaction();const c=await directAccess(conn,req.params.id,req.session.user,true);
 if(c.status!=='direct_arranging'||req.session.user.role!=='student'||c.custody!=='finder'||c.report_status!=='published')throw err('Direct handover is not available.',409);
 const [r]=await conn.query('SELECT * FROM direct_returns WHERE claim_id=? FOR UPDATE',[c.id]);const d=r[0];
 if(!d?.accepted_at||!d.meeting_at||!d.meeting_location)throw err('Both students must agree on a meeting first.',409);
 const isOwner=req.session.user.id===c.claimant_id,column=isOwner?'owner_confirmed_at':'finder_confirmed_at',other=isOwner?'finder_confirmed_at':'owner_confirmed_at';
 if(d[column])throw err('You have already confirmed this handover.',409);
 await conn.query(`UPDATE direct_returns SET ${column}=UTC_TIMESTAMP() WHERE claim_id=?`,[c.id]);
 if(d[other]){
  await conn.query("UPDATE claims SET status='completed',handed_over_at=UTC_TIMESTAMP() WHERE id=?",[c.id]);
  await conn.query("UPDATE reports SET status='returned' WHERE id=? AND status='published'",[c.found_report_id]);
  if(c.linked_lost_report_id)await conn.query("UPDATE reports SET status='recovered' WHERE id=? AND owner_id=? AND kind='lost' AND status IN ('published','pending_review','changes_requested')",[c.linked_lost_report_id,c.claimant_id]);
  await notify(conn,c.claimant_id,'Both students confirmed the direct return. Item marked returned.',`/app/direct/${c.id}`);
  await notify(conn,c.finder_id,'Both students confirmed the direct return. Thank you.',`/app/direct/${c.id}`);
  await audit(conn,req.session.user.id,'direct_handover_completed','claim',c.id);
 }else await notify(conn,isOwner?c.finder_id:c.claimant_id,'The other student confirmed the direct handover. Please confirm only after the actual exchange.',`/app/direct/${c.id}`);
 await audit(conn,req.session.user.id,'direct_handover_confirmed','claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.post('/api/direct/:id/dispute',auth,directLimiter,wrap(async(req,res)=>{
 const reason=clean(req.body.reason,1000);if(reason.length<10||reason.length>1000)throw err('Describe the issue in 10 to 1,000 characters.');
 const conn=await pool.getConnection();try{await conn.beginTransaction();const c=await directAccess(conn,req.params.id,req.session.user,true);
 if(c.status!=='direct_arranging'||req.session.user.role!=='student')throw err('This return cannot be disputed now.',409);
 await conn.query("UPDATE claims SET status='direct_disputed' WHERE id=?",[c.id]);await conn.query('UPDATE direct_returns SET dispute_reason=?,disputed_by=?,disputed_at=UTC_TIMESTAMP() WHERE claim_id=?',[reason,req.session.user.id,c.id]);
 await notify(conn,c.claimant_id,'Direct return paused for a security dispute review.',`/app/direct/${c.id}`);await notify(conn,c.finder_id,'Direct return paused for a security dispute review.',`/app/direct/${c.id}`);
 await audit(conn,req.session.user.id,'direct_dispute_opened','claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
app.post('/api/staff/direct/:id/resolve',auth,staff,wrap(async(req,res)=>{
 const action=req.body.action;if(!['resume','require_desk'].includes(action))throw err('Invalid dispute action.');
 const conn=await pool.getConnection();try{await conn.beginTransaction();const [initial]=await conn.query('SELECT found_report_id FROM claims WHERE id=?',[req.params.id]);if(!initial[0])throw err('Claim not found.',404);
 const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[initial[0].found_report_id]);const r=rr[0];const [cr]=await conn.query('SELECT * FROM claims WHERE id=? FOR UPDATE',[req.params.id]);const c=cr[0];
 if(!c||c.status!=='direct_disputed'||c.return_method!=='direct'||r.approved_claim_id!==c.id||r.status!=='published')throw err('Claim is not awaiting direct-return dispute resolution.',409);
 await conn.query('UPDATE direct_returns SET meeting_location=NULL,meeting_at=NULL,proposed_by=NULL,accepted_by=NULL,accepted_at=NULL,owner_confirmed_at=NULL,finder_confirmed_at=NULL WHERE claim_id=?',[c.id]);
 await conn.query('UPDATE claims SET status=?,return_method=? WHERE id=?',[action==='resume'?'direct_arranging':'awaiting_desk',action==='resume'?'direct':'security',c.id]);
 await notify(conn,c.claimant_id,action==='resume'?'Security reopened direct-return arrangements.':'Security directed this return to the campus collection desk.',`/app/claim/${c.id}`);
 await notify(conn,r.owner_id,action==='resume'?'Security reopened direct-return arrangements.':'Please hand the item to security for desk collection.',`/app/report/${r.id}`);
 await audit(conn,req.session.user.id,'direct_dispute_'+action,'claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));

app.get('/api/notifications',auth,wrap(async(req,res)=>{const [rr]=await pool.query('SELECT id,body,target_path,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 30',[req.session.user.id]);res.json({items:rr});}));
app.post('/api/notifications/:id/read',auth,wrap(async(req,res)=>{await pool.query('UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE id=? AND user_id=?',[req.params.id,req.session.user.id]);res.json({ok:true});}));

app.get('/api/staff/overview',auth,staff,wrap(async(req,res)=>{const [reports]=await pool.query("SELECT r.*,u.full_name AS reporter_name,u.registration_no AS reporter_reg FROM reports r JOIN users u ON u.id=r.owner_id WHERE r.status IN ('pending_review','changes_requested') ORDER BY r.created_at ASC LIMIT 150");const [claims]=await pool.query(`${claimSelect} WHERE c.status IN ('pending','info_requested','approved','awaiting_desk','ready_for_pickup','direct_arranging','direct_disputed') ORDER BY c.created_at ASC LIMIT 150`);const [receipts]=await pool.query("SELECT r.*,u.full_name AS reporter_name,u.registration_no AS reporter_reg FROM reports r JOIN users u ON u.id=r.owner_id WHERE r.kind='found' AND r.status='published' AND r.desk_confirmed_at IS NULL ORDER BY r.created_at ASC LIMIT 150");const [links]=await pool.query("SELECT l.id,l.lost_report_id,l.found_report_id,a.title AS lost_title,b.title AS found_title FROM report_links l JOIN reports a ON a.id=l.lost_report_id JOIN reports b ON b.id=l.found_report_id ORDER BY l.created_at DESC LIMIT 30");res.json({receipts:receipts.map(r=>({...publicReport(r,{staffView:true}),reporter_name:r.reporter_name,reporter_reg:r.reporter_reg})),reports:reports.map(r=>({...publicReport(r,{staffView:true}),reporter_name:r.reporter_name,reporter_reg:r.reporter_reg})),claims:claims.map(c=>publicClaim(c,{staffView:true})),links});}));
app.get('/api/staff/search',auth,staff,wrap(async(req,res)=>{const q=clean(req.query.ref,40);if(!q)return res.json({reports:[],claims:[]});const [r]=await pool.query('SELECT * FROM reports WHERE ref_no LIKE ? ORDER BY created_at DESC LIMIT 30',[`%${q}%`]);const [c]=await pool.query(`${claimSelect} WHERE c.ref_no LIKE ? ORDER BY c.created_at DESC LIMIT 30`,[`%${q}%`]);res.json({reports:r.map(x=>publicReport(x,{staffView:true})),claims:c.map(x=>publicClaim(x,{staffView:true}))});}));
app.post('/api/staff/reports/:id/review',auth,staff,wrap(async(req,res)=>{const decision=req.body.decision,note=clean(req.body.note,1200);if(!['publish','corrections','reject'].includes(decision))throw err('Invalid review decision.');if(decision==='corrections'&&!note)throw err('Explain the required correction.');const conn=await pool.getConnection();try{await conn.beginTransaction();const [rr]=await conn.query('SELECT id,owner_id,status FROM reports WHERE id=? FOR UPDATE',[req.params.id]);const r=rr[0];if(!r||!['pending_review','changes_requested'].includes(r.status))throw err('Report is no longer awaiting review.',409);const status={publish:'published',corrections:'changes_requested',reject:'rejected'}[decision];await conn.query('UPDATE reports SET status=?,staff_note=? WHERE id=?',[status,note||null,r.id]);await notify(conn,r.owner_id,decision==='publish'?'Your report is now published.':decision==='corrections'?'Your report needs corrections.':'Your report was declined.',`/app/report/${r.id}`);await audit(conn,req.session.user.id,'report_'+decision,'report',r.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));
app.post('/api/staff/reports/:id/desk-receipt',auth,staff,wrap(async(req,res)=>{const desk=clean(req.body.desk_location,120);if(!desk)throw err('Enter the actual security desk location.');const conn=await pool.getConnection();try{await conn.beginTransaction();const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[req.params.id]);const r=rr[0];if(!r||r.kind!=='found'||r.status!=='published')throw err('Found report is not available.',409);if(r.desk_confirmed_at)throw err('Desk receipt already confirmed.',409);await conn.query("UPDATE reports SET custody='security',desk_location=?,desk_confirmed_by=?,desk_confirmed_at=UTC_TIMESTAMP() WHERE id=?",[desk,req.session.user.id,r.id]);if(r.approved_claim_id){const [cr]=await conn.query('SELECT * FROM claims WHERE id=? FOR UPDATE',[r.approved_claim_id]);if(cr[0]&&['approved','awaiting_desk','direct_arranging','direct_disputed'].includes(cr[0].status)){await conn.query("UPDATE claims SET status='ready_for_pickup',return_method='security',pickup_instructions=? WHERE id=?",[clean(req.body.instructions,1000)||config.pickup_instructions,cr[0].id]);await notify(conn,cr[0].claimant_id,'Your approved item is ready for pickup.',`/app/claim/${cr[0].id}`);}}await audit(conn,req.session.user.id,'desk_receipt','report',r.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));
app.post('/api/staff/claims/:id/decision',auth,staff,wrap(async(req,res)=>{const decision=req.body.decision,question=clean(req.body.question,1500),instructions=clean(req.body.instructions,1000);if(!['approve','decline','request_info'].includes(decision))throw err('Invalid decision.');if(decision==='request_info'&&!question)throw err('Enter a question for the claimant.');const conn=await pool.getConnection();try{await conn.beginTransaction();const [initial]=await conn.query('SELECT found_report_id FROM claims WHERE id=?',[req.params.id]);if(!initial[0])throw err('Claim not found.',404);
 // Always lock the item BEFORE the claim. This serializes competing approvals.
 const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[initial[0].found_report_id]);const r=rr[0];const [cr]=await conn.query('SELECT * FROM claims WHERE id=? FOR UPDATE',[req.params.id]);const c=cr[0];if(!c||r.status!=='published'||!['pending','info_requested'].includes(c.status))throw err('Claim cannot be reviewed in its current state.',409);
 if(decision==='approve'){if(r.approved_claim_id)throw err('A different claim is already approved for this item.',409);const ready=!!r.desk_confirmed_at;const direct=!ready&&r.custody==='finder';await conn.query('UPDATE reports SET approved_claim_id=? WHERE id=?',[c.id,r.id]);await conn.query('UPDATE claims SET status=?,return_method=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP(),pickup_instructions=? WHERE id=?',[ready?'ready_for_pickup':direct?'direct_arranging':'awaiting_desk',ready?'security':direct?'direct':null,req.session.user.id,ready?(instructions||config.pickup_instructions):null,c.id]);if(direct)await conn.query('INSERT INTO direct_returns(claim_id) VALUES(?)',[c.id]);const [otherClaims]=await conn.query("SELECT id,claimant_id FROM claims WHERE found_report_id=? AND id<>? AND status IN ('pending','info_requested')",[r.id,c.id]);
 await conn.query("UPDATE claims SET status='declined',reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE found_report_id=? AND id<>? AND status IN ('pending','info_requested')",[req.session.user.id,r.id,c.id]);
 for(const other of otherClaims)await notify(conn,other.claimant_id,'A different ownership claim was approved for this item.',`/app/claim/${other.id}`);
 if(direct)await notify(conn,r.owner_id,'An ownership claim was verified. Open Direct returns to arrange a safe handover.',`/app/direct/${c.id}`);await notify(conn,c.claimant_id,ready?'Ownership verified. Your item is ready for pickup.':direct?'Ownership verified. Secure direct return chat is now available.':'Ownership verified. Waiting for security desk receipt.',`/app/claim/${c.id}`);
 }else if(decision==='decline'){if(r.approved_claim_id===c.id)throw err('Already approved.',409);await conn.query("UPDATE claims SET status='declined',reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE id=?",[req.session.user.id,c.id]);await notify(conn,c.claimant_id,'Campus security has declined your claim.',`/app/claim/${c.id}`);
 }else{await conn.query("UPDATE claims SET status='info_requested',reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE id=?",[req.session.user.id,c.id]);await conn.query('INSERT INTO claim_messages(claim_id,author_id,message) VALUES(?,?,?)',[c.id,req.session.user.id,question]);await notify(conn,c.claimant_id,'Campus security requested more ownership information.',`/app/claim/${c.id}`);}
 await audit(conn,req.session.user.id,'claim_'+decision,'claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));
app.post('/api/staff/claims/:id/handover',auth,staff,wrap(async(req,res)=>{const conn=await pool.getConnection();try{await conn.beginTransaction();const [initial]=await conn.query('SELECT found_report_id FROM claims WHERE id=?',[req.params.id]);if(!initial[0])throw err('Claim not found.',404);const [rr]=await conn.query('SELECT * FROM reports WHERE id=? FOR UPDATE',[initial[0].found_report_id]);const r=rr[0];const [cr]=await conn.query('SELECT * FROM claims WHERE id=? FOR UPDATE',[req.params.id]);const c=cr[0];if(!c||r.approved_claim_id!==c.id||c.status!=='ready_for_pickup'||!r.desk_confirmed_at||r.status!=='published')throw err('Ownership approval and confirmed desk receipt are both required before handover.',409);await conn.query("UPDATE claims SET status='completed',handed_over_by=?,handed_over_at=UTC_TIMESTAMP() WHERE id=?",[req.session.user.id,c.id]);await conn.query("UPDATE reports SET status='returned' WHERE id=?",[r.id]);if(c.linked_lost_report_id)await conn.query("UPDATE reports SET status='recovered' WHERE id=? AND owner_id=? AND kind='lost' AND status IN ('published','pending_review','changes_requested')",[c.linked_lost_report_id,c.claimant_id]);await notify(conn,c.claimant_id,'Item collection confirmed. Your claim is complete.',`/app/claim/${c.id}`);await notify(conn,r.owner_id,'The found item has been returned to its verified owner.',`/app/report/${r.id}`);await audit(conn,req.session.user.id,'item_handed_over','claim',c.id);await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();throw e;}finally{conn.release();}}));
app.get('/api/staff/handovers.csv',auth,staff,wrap(async(req,res)=>{const [rows]=await pool.query("SELECT c.ref_no AS claim_reference,r.ref_no AS item_reference,r.title,r.desk_location,c.handed_over_at,u.full_name AS staff_member FROM claims c JOIN reports r ON r.id=c.found_report_id LEFT JOIN users u ON u.id=c.handed_over_by WHERE c.status='completed' AND (c.return_method='security' OR c.return_method IS NULL) ORDER BY c.handed_over_at DESC LIMIT 10000");const header=['Claim reference','Item reference','Item','Desk','Handover time (UTC)','Staff'];const lines=[header.map(csvCell).join(','),...rows.map(r=>[r.claim_reference,r.item_reference,r.title,r.desk_location,r.handed_over_at,r.staff_member].map(csvCell).join(','))];res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="campus-handovers.csv"','Cache-Control':'no-store'});res.send('\ufeff'+lines.join('\r\n'));}));

app.use('/api',(req,res)=>res.status(404).json({error:'API endpoint not found.'}));
app.use('/assets',express.static(path.join(__dirname,'public/assets'),{maxAge:production?'7d':0,immutable:production}));
app.get(['/','/app','/app/*','/privacy','/terms','/support','/recovery','/activate','/reset','/complete-registration'],(req,res)=>res.sendFile(path.join(__dirname,'public/index.html')));
app.use((req,res)=>res.status(404).send('Page not found.'));
app.use((e,req,res,next)=>{if(e instanceof multer.MulterError){return res.status(400).json({error:e.code==='LIMIT_FILE_SIZE'?'Maximum image size is 5 MB.':e.message});}if(e.code==='ER_DATA_TOO_LONG')e=err('A field exceeds its maximum length.');const status=e.status||500;if(status>=500)console.error('Internal error:',e);if(req.path.startsWith('/api/'))return res.status(status).json({error:status>=500?'An unexpected server error occurred.':e.message});res.status(status).send(status>=500?'Server error':e.message);});
if(require.main===module){const port=Number(process.env.PORT||3000);app.listen(port,()=>console.log(`Campus Lost & Found running on port ${port}`));}
module.exports={app,pool};
