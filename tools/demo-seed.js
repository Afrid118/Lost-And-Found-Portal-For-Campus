'use strict';
require('dotenv').config();
const mysql=require('mysql2/promise');
const bcrypt=require('bcrypt');
(async()=>{
 if(process.env.NODE_ENV==='production'||process.env.DEMO_SEED_CONFIRM!=='YES')throw Error('Demo seed is for disposable LOCAL databases ONLY. Run with DEMO_SEED_CONFIRM=YES and never on production.');
 const c=await mysql.createConnection({host:process.env.MYSQL_HOST,port:Number(process.env.MYSQL_PORT||3306),user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,database:process.env.MYSQL_DATABASE});
 const users=[
  ['DEMO0001','Demo Student A','student.a@example.invalid','student','DemoPortalPass!2026'],
  ['DEMO0002','Demo Student B','student.b@example.invalid','student','DemoPortalPass!2026'],
  ['DEMOSTAFF','Demo Security Officer','staff@example.invalid','staff','DemoStaffPass!2026']
 ];
 try{for(const [reg,name,email,role,password] of users){const hash=await bcrypt.hash(password,12);await c.query('INSERT INTO users(registration_no,full_name,email,role,password_hash,active) VALUES(?,?,?,?,?,1) ON DUPLICATE KEY UPDATE full_name=VALUES(full_name),email=VALUES(email),role=VALUES(role),password_hash=VALUES(password_hash),active=1',[reg,name,email,role,hash]);}
 console.log('LOCAL DEMO USERS (do not use in production):');for(const u of users)console.log(`${u[0]} | ${u[4]} | ${u[3]}`);
 }finally{await c.end()}
})().catch(e=>{console.error(e);process.exit(1)});
