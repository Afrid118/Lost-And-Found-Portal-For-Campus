'use strict';
// Safe convenience for the explicitly disposable Docker LOCAL demo.
// Never seeds when the database has existing accounts; never allowed in production.
require('dotenv').config();
const mysql=require('mysql2/promise');
const {spawnSync}=require('node:child_process');
(async()=>{
 if(process.env.NODE_ENV==='production'||process.env.SEED_LOCAL_DEMO!=='YES'){
  console.log('Local demo seeding is disabled.');return;
 }
 const db=await mysql.createConnection({
  host:process.env.MYSQL_HOST||'127.0.0.1',port:Number(process.env.MYSQL_PORT||3306),
  user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,database:process.env.MYSQL_DATABASE
 });
 let count;
 try{const [rows]=await db.query('SELECT COUNT(*) AS total FROM users');count=Number(rows[0].total);}
 finally{await db.end();}
 if(count){console.log(`Database already has ${count} account(s). Skipping demo seed.`);return;}
 const result=spawnSync(process.execPath,['tools/demo-seed.js'],{
  stdio:'inherit',env:{...process.env,DEMO_SEED_CONFIRM:'YES'}
 });
 if(result.error)throw result.error;
 if(result.status!==0)throw new Error(`Demo seed exited with status ${result.status}`);
})().catch(e=>{console.error('Local demo seed failed:',e.message);process.exitCode=1;});
