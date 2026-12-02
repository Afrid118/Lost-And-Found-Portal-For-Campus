'use strict';
require('dotenv').config();
const mysql=require('mysql2/promise');
const {token,hash}=require('../lib');
const args=process.argv.slice(2);
function opt(k){const i=args.indexOf('--'+k);return i>=0?args[i+1]:undefined;}
(async()=>{
 const reg=opt('reg'),name=opt('name'),email=opt('email')||null,role=opt('role')||'student';
 if(!reg||reg.length>50||!name||name.length>120||!['student','staff'].includes(role)||!email||!/^\S+@\S+\.\S+$/.test(email))throw Error('Usage: npm run provision -- --reg REG_NO --name "Full Name" --email verified@campus.edu --role student|staff');
 if(!process.env.APP_URL)throw Error('APP_URL must be configured.');
const c = await mysql.createConnection({ host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306), user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD, database: process.env.MYSQL_DATABASE, timezone: 'Z', ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
 try{
  await c.beginTransaction();const [rr]=await c.query('SELECT id,active FROM users WHERE registration_no=? FOR UPDATE',[reg]);let id;
  if(rr[0]){if(rr[0].active)throw Error('An active account with that registration number already exists. Do not change roles through provisioning.');id=rr[0].id;await c.query('UPDATE users SET full_name=?,email=?,role=? WHERE id=?',[name,email,role,id]);}
  else{const [r]=await c.query('INSERT INTO users(registration_no,full_name,email,role,active) VALUES(?,?,?,?,0)',[reg,name,email,role]);id=r.insertId;}
  const t=token();await c.query("DELETE FROM password_tokens WHERE user_id=? AND kind='activate'",[id]);await c.query("INSERT INTO password_tokens(user_id,token_hash,kind,expires_at) VALUES(?,?,'activate',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 72 HOUR))",[id,hash(t)]);await c.commit();
  console.log('\nAccount created for a VERIFIED campus-roster identity.');
  console.log('Securely give this SINGLE-USE link to the verified person (expires in 72 hours):');
  console.log(`${process.env.APP_URL}/activate?token=${t}`);
  console.log('This token is shown once. Do not log it in a shared terminal.');
 }catch(e){await c.rollback();throw e;}finally{await c.end()}
})().catch(e=>{console.error(e.message);process.exit(1)});
