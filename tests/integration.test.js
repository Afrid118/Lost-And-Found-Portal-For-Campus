'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {indiaToday}=require('../lib');

if(process.env.INTEGRATION_TEST_DB!=='YES'){
 test('MySQL end-to-end tests require INTEGRATION_TEST_DB=YES and a disposable MySQL database',{skip:'No configured integration database.'},()=>{});
}else{
 require('dotenv').config();
 const bcrypt=require('bcrypt');
 const {app,pool}=require('../server');
 const run=crypto.randomBytes(4).toString('hex').toUpperCase();
 const users=[['INA'+run,'Integration Student A','student'],['INB'+run,'Integration Student B','student'],['INC'+run,'Integration Competitor','student'],['INS'+run,'Integration Security Officer','staff'],['INT'+run,'Integration Security Officer Two','staff']];
 const password='LongTestPass!271828';
 class Client{
  constructor(base){this.base=base;this.cookie='';this.csrf='';}
  async request(route,method='GET',data=null){const headers={Accept:'application/json'};if(this.cookie)headers.Cookie=this.cookie;if(method!=='GET')headers['X-CSRF-Token']=this.csrf;
   let body;if(data instanceof FormData)body=data;else if(data!==null){headers['Content-Type']='application/json';body=JSON.stringify(data)}
   const resp=await fetch(this.base+route,{method,headers,body,redirect:'manual'});
   const set=resp.headers.get('set-cookie');if(set)this.cookie=set.split(';')[0];const ctype=resp.headers.get('content-type')||'';
   const out=ctype.includes('json')?await resp.json():await resp.text();return {status:resp.status,data:out,headers:resp.headers};
  }
  async login(reg){const s=await this.request('/api/session');this.csrf=s.data.csrf;const l=await this.request('/api/login','POST',{registration_no:reg,password});assert.equal(l.status,200,JSON.stringify(l.data));this.csrf=l.data.csrf;return l;}
  async relogin(reg){await this.request('/api/logout','POST',{});this.cookie='';this.csrf='';return this.login(reg)}
 }
 function report(kind,over={}){return {kind,title:'Casio scientific calculator',category:'Electronics',incident_date:indiaToday(),location:'Central Library',description:'Grey Casio scientific calculator with slide cover',private_detail:'Small scratch inside battery compartment',custody:kind==='found'?'finder':'',idempotency_key:crypto.randomUUID().replace(/-/g,''),...over};}
 function multipart(b,photo=null){const fd=new FormData();for(const [k,v] of Object.entries(b))fd.append(k,String(v));if(photo)fd.append('photo',new Blob([photo.bytes],{type:photo.type}),'item.png');return fd;}
 test('complete calculator-return flow, security, collisions, persistence, and exports',{timeout:120000},async()=>{
  const h=await bcrypt.hash(password,12);
  for(const [reg,name,role] of users)await pool.query('INSERT INTO users(registration_no,full_name,role,password_hash,active) VALUES(?,?,?,?,1)',[reg,name,role,h]);
  let server=await new Promise(resolve=>{const instance=app.listen(0,()=>resolve(instance));});let base=`http://127.0.0.1:${server.address().port}`;
  const A=new Client(base),B=new Client(base),C=new Client(base),S=new Client(base),S2=new Client(base),guest=new Client(base);
  try{
   assert.equal((await guest.request('/api/reports')).status,401,'All listings require authentication.');
   const guestSession=await guest.request('/api/session');guest.csrf=guestSession.data.csrf;
   assert.equal((await guest.request('/api/login','POST',{registration_no:'NO_SUCH_USER',password})).status,401);
   await A.login(users[0][0]);await B.login(users[1][0]);await C.login(users[2][0]);await S.login(users[3][0]);await S2.login(users[4][0]);
   assert.equal((await A.request('/api/staff/overview')).status,403,'Students cannot access staff queues.');
   assert.equal((await fetch(base+'/api/logout',{method:'POST',headers:{Cookie:A.cookie,'Content-Type':'application/json'},body:'{}'})).status,403,'Mutating requests require a CSRF token.');

   const lost=report('lost');const lostFirst=await A.request('/api/reports','POST',multipart(lost));
   assert.equal(lostFirst.status,201,JSON.stringify(lostFirst.data));
   const lostId=lostFirst.data.id;
   const duplicate=await A.request('/api/reports','POST',multipart(lost));
   assert.equal(duplicate.status,200);assert.equal(duplicate.data.id,lostId,'Retry must not create a duplicate report.');

   const found=report('found',{private_detail:'Identifiable nick under key 7',linked_lost_id:lostId});
   const bad=await B.request('/api/reports','POST',multipart(found,{bytes:Buffer.from('<script>not an image</script>'),type:'image/png'}));
   assert.equal(bad.status,400,'Server rejects spoofed image contents.');
   const validPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/B9sAAAAASUVORK5CYII=','base64');
   const saved=await B.request('/api/reports','POST',multipart(found,{bytes:validPng,type:'image/png'}));
   assert.equal(saved.status,201,JSON.stringify(saved.data));const foundId=saved.data.id;
   assert.equal((await A.request(`/api/reports/${foundId}`)).status,404,'Pending report is not visible to unrelated student.');
   assert.equal((await A.request(`/api/reports/${foundId}/photo`)).status,404,'Pending photo is private.');
   assert.equal((await B.request(`/api/reports/${foundId}/photo`)).status,200,'Owner can see own image.');
   assert.equal((await S.request(`/api/reports/${foundId}`)).status,200,'Staff can review pending report.');

   assert.equal((await S.request(`/api/staff/reports/${lostId}/review`,'POST',{decision:'publish'})).status,200);
   assert.equal((await S.request(`/api/staff/reports/${foundId}/review`,'POST',{decision:'publish'})).status,200);
   const listed=await A.request('/api/reports?kind=found&category=Electronics&location=Central%20Library&q=calculator');
   assert.equal(listed.status,200);
   assert(listed.data.items.some(x=>x.id===foundId));
   assert(!JSON.stringify(listed.data).includes(found.private_detail),'Public listings cannot expose private details.');
   assert.equal((await A.request(`/api/reports/${foundId}/photo`)).status,200,'Approved photo is visible to signed-in students.');
   const match=await A.request(`/api/reports/${lostId}/matches`);assert(match.data.items.some(x=>x.report.id===foundId));

   const claim=await A.request('/api/claims','POST',{found_report_id:foundId,linked_lost_report_id:lostId,evidence:'The concealed scratch underneath key 7 matches my calculator.'});
   assert.equal(claim.status,201,JSON.stringify(claim.data));const claimId=claim.data.id;
   const second=await C.request('/api/claims','POST',{found_report_id:foundId,evidence:'I believe this calculator belongs to me because of the grey cover.'});
   assert.equal(second.status,201);const rivalId=second.data.id;
   assert.equal((await B.request(`/api/claims/${claimId}`)).status,404,'Finder cannot read another student’s claim evidence.');
   assert.equal((await C.request(`/api/claims/${claimId}`)).status,404,'Competing claimant cannot read evidence.');
   assert.equal((await A.request(`/api/claims/${claimId}`)).status,200);
   assert.equal((await S.request(`/api/claims/${claimId}`)).status,200);
   assert.equal((await S.request(`/api/staff/claims/${claimId}/decision`,'POST',{decision:'approve'})).status,200);
   assert.equal((await S.request(`/api/staff/claims/${rivalId}/decision`,'POST',{decision:'approve'})).status,409,'A second claim cannot be approved.');
   const before=A.request(`/api/claims/${claimId}`);assert.equal((await before).data.claim.status,'direct_arranging');
   assert.equal((await S.request(`/api/staff/claims/${claimId}/handover`,'POST',{})).status,409,'Handover is blocked before desk receipt.');
   assert.equal((await S.request(`/api/staff/reports/${foundId}/desk-receipt`,'POST',{desk_location:'Main Gate Security Desk',instructions:'Bring your university ID and claim number.'})).status,200);
   const ready=await A.request(`/api/claims/${claimId}`);assert.equal(ready.data.claim.status,'ready_for_pickup');assert.equal(ready.data.claim.desk_location,'Main Gate Security Desk');
   assert.equal((await S.request(`/api/staff/claims/${claimId}/handover`,'POST',{})).status,200);
   assert.equal((await A.request(`/api/claims/${claimId}`)).data.claim.status,'completed');
   assert.equal((await B.request(`/api/reports/${foundId}`)).data.report.status,'returned');
   assert.equal((await A.request(`/api/reports/${lostId}`)).data.report.status,'recovered');
   assert.equal((await C.request('/api/claims','POST',{found_report_id:foundId,evidence:'Trying to claim after the return is closed.'})).status,409);

   // Two different staff accounts concurrently attempt competing ownership approvals.
   // A single InnoDB row lock on the found report must serialize the decisions.
   const raceFound=await B.request('/api/reports','POST',multipart(report('found',{title:'Second practice calculator',private_detail:'A distinctive symbol behind the display'})));
   assert.equal(raceFound.status,201);
   assert.equal((await S.request(`/api/staff/reports/${raceFound.data.id}/review`,'POST',{decision:'publish'})).status,200);
   const raceA=await A.request('/api/claims','POST',{found_report_id:raceFound.data.id,evidence:'I know the engraved symbol behind the display of this calculator.'});
   const raceC=await C.request('/api/claims','POST',{found_report_id:raceFound.data.id,evidence:'I can identify the mark on the display and calculator case.'});
   assert.equal(raceA.status,201);assert.equal(raceC.status,201);
   const result=await Promise.all([
    S.request(`/api/staff/claims/${raceA.data.id}/decision`,'POST',{decision:'approve'}),
    S2.request(`/api/staff/claims/${raceC.data.id}/decision`,'POST',{decision:'approve'})
   ]);
   assert.deepEqual(result.map(x=>x.status).sort((a,b)=>a-b),[200,409],'Exactly one competing approval should succeed.');
   const foundAfterRace=await S.request(`/api/reports/${raceFound.data.id}`);
   assert([raceA.data.id,raceC.data.id].includes(foundAfterRace.data.report.approved_claim_id));

   // A fresh found item stays with the finder: secure owner/finder direct chat and dual confirmation.
   const directFound=await B.request('/api/reports','POST',multipart(report('found',{title:'Direct return calculator',private_detail:'Hidden label under the battery cover'})));
   assert.equal(directFound.status,201);assert.equal((await S.request(`/api/staff/reports/${directFound.data.id}/review`,'POST',{decision:'publish'})).status,200);
   const dc=await A.request('/api/claims','POST',{found_report_id:directFound.data.id,evidence:'My hidden label is printed inside the battery cover of this practice calculator.'});assert.equal(dc.status,201);
   assert.equal((await S.request(`/api/staff/claims/${dc.data.id}/decision`,'POST',{decision:'approve'})).status,200);
   assert.equal((await A.request(`/api/claims/${dc.data.id}`)).data.claim.status,'direct_arranging');
   assert.equal((await A.request(`/api/direct/${dc.data.id}`)).status,200);
   assert.equal((await B.request(`/api/direct/${dc.data.id}`)).status,200);
   assert.equal((await C.request(`/api/direct/${dc.data.id}`)).status,404,'Unrelated student cannot read direct conversation.');
   assert.equal((await S.request(`/api/direct/${dc.data.id}`)).status,403,'Staff cannot read ordinary private chat.');
   assert.equal((await B.request(`/api/claims/${dc.data.id}`)).status,404,'Finder cannot read private ownership evidence.');
   assert.equal((await A.request(`/api/direct/${dc.data.id}/messages`,'POST',{message:'Shall we meet at the Central Library entrance?'})).status,201);
   assert.equal((await B.request(`/api/direct/${dc.data.id}/messages`,'POST',{message:'Yes, please suggest a time.'})).status,201);
   const chat=await A.request(`/api/direct/${dc.data.id}`);assert.equal(chat.data.messages.length,2);
   assert.equal((await A.request(`/api/direct/${dc.data.id}/confirm`,'POST',{})).status,409,'Meeting agreement required first.');
   const meetingAt=new Date(Date.now()+86400000).toISOString();
   assert.equal((await A.request(`/api/direct/${dc.data.id}/meeting`,'POST',{location:'Central Library entrance',at:meetingAt})).status,200);
   assert.equal((await A.request(`/api/direct/${dc.data.id}/accept`,'POST',{})).status,409,'Proposer cannot accept own meeting.');
   assert.equal((await B.request(`/api/direct/${dc.data.id}/accept`,'POST',{})).status,200);
   assert.equal((await A.request(`/api/direct/${dc.data.id}/confirm`,'POST',{})).status,200);
   assert.equal((await A.request(`/api/claims/${dc.data.id}`)).data.claim.status,'direct_arranging','One confirmation does not complete return.');
   assert.equal((await B.request(`/api/direct/${dc.data.id}/confirm`,'POST',{})).status,200);
   assert.equal((await A.request(`/api/claims/${dc.data.id}`)).data.claim.status,'completed');
   assert.equal((await A.request(`/api/reports/${directFound.data.id}`)).data.report.status,'returned');
   assert.equal((await C.request(`/api/direct/${dc.data.id}/messages`,'POST',{message:'Unauthorized'})).status,404);

   // Report a problem and require security-desk fallback on another fresh approved claim.
   const disputeFound=await B.request('/api/reports','POST',multipart(report('found',{title:'Disputed practice calculator'})));
   assert.equal(disputeFound.status,201);assert.equal((await S.request(`/api/staff/reports/${disputeFound.data.id}/review`,'POST',{decision:'publish'})).status,200);
   const disputeClaim=await A.request('/api/claims','POST',{found_report_id:disputeFound.data.id,evidence:'I know the distinguishing marks on this fictional practice item.'});assert.equal(disputeClaim.status,201);
   assert.equal((await S.request(`/api/staff/claims/${disputeClaim.data.id}/decision`,'POST',{decision:'approve'})).status,200);
   assert.equal((await A.request(`/api/direct/${disputeClaim.data.id}/dispute`,'POST',{reason:'I do not feel comfortable arranging a private handover.'})).status,200);
   assert.equal((await S.request(`/api/direct/${disputeClaim.data.id}`)).status,200,'Staff can review reported dispute.');
   assert.equal((await B.request(`/api/direct/${disputeClaim.data.id}/messages`,'POST',{message:'Should be blocked'})).status,409);
   assert.equal((await S.request(`/api/staff/direct/${disputeClaim.data.id}/resolve`,'POST',{action:'require_desk'})).status,200);
   assert.equal((await A.request(`/api/claims/${disputeClaim.data.id}`)).data.claim.status,'awaiting_desk');
   assert.equal((await S.request(`/api/staff/reports/${disputeFound.data.id}/desk-receipt`,'POST',{desk_location:'Main Gate Security Desk'})).status,200);
   assert.equal((await A.request(`/api/claims/${disputeClaim.data.id}`)).data.claim.status,'ready_for_pickup');

   const csv=await S.request('/api/staff/handovers.csv');assert.equal(csv.status,200);
   assert(csv.data.includes('Main Gate Security Desk'));assert(!csv.data.includes('key 7'));assert(!csv.data.includes('password_hash'));
   assert.equal((await A.request('/privacy')).status,200);
   assert.equal((await A.request('/terms')).status,200);

   await A.relogin(users[0][0]);await B.relogin(users[1][0]);
   assert.equal((await A.request(`/api/reports/${lostId}`)).data.report.status,'recovered');
   assert.equal((await B.request(`/api/reports/${foundId}`)).data.report.status,'returned');
   await new Promise(resolve=>server.close(resolve));
   server=await new Promise(resolve=>{const instance=app.listen(0,()=>resolve(instance));});base=`http://127.0.0.1:${server.address().port}`;
   for(const client of [A,B,C,S,S2])client.base=base;
   assert.equal((await A.request('/api/my/claims')).data.items.find(x=>x.id===claimId).status,'completed','Sessions and saved claims survive server listener restart.');
  }finally{
   if(server.listening)await new Promise(resolve=>server.close(resolve));
   await pool.end();
  }
 });
}
