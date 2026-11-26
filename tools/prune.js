'use strict';
// Manual GDPR/retention assistance: dry-run unless --apply is explicitly supplied.
require('dotenv').config();
const mysql=require('mysql2/promise');
const fs=require('fs/promises');
const path=require('path');
(async()=>{
 const days=Number(process.env.DATA_RETENTION_DAYS);if(!Number.isInteger(days)||days<30)throw Error('Set DATA_RETENTION_DAYS to an approved integer >=30.');
 const apply=process.argv.includes('--apply');const c=await mysql.createConnection({host:process.env.MYSQL_HOST,port:Number(process.env.MYSQL_PORT||3306),user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,database:process.env.MYSQL_DATABASE,ssl:process.env.MYSQL_SSL==='true'?{rejectUnauthorized:true}:undefined});
 const [rr]=await c.query(`SELECT r.id,r.image_path FROM reports r WHERE r.status IN ('withdrawn','recovered','returned','rejected') AND r.updated_at < DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY) AND NOT EXISTS (SELECT 1 FROM claims c WHERE (c.found_report_id=r.id OR c.linked_lost_report_id=r.id) AND c.status NOT IN ('completed','declined'))`,[days]);
 console.log(`${rr.length} closed reports older than ${days} days are eligible for retention review; --apply deletes these and their linked claims.`);
 if(!apply){await c.end();return;}
 try{await c.beginTransaction();for(const r of rr){await c.query('DELETE FROM report_links WHERE lost_report_id=? OR found_report_id=?',[r.id,r.id]);const [claims]=await c.query('SELECT id FROM claims WHERE found_report_id=?',[r.id]);for(const cl of claims){await c.query('DELETE FROM claim_messages WHERE claim_id=?',[cl.id]);await c.query("DELETE FROM audit_events WHERE subject_type='claim' AND subject_id=?",[cl.id]);await c.query('DELETE FROM claims WHERE id=?',[cl.id]);await c.query('DELETE FROM notifications WHERE target_path=?',[`/app/claim/${cl.id}`]);}await c.query("DELETE FROM audit_events WHERE subject_type='report' AND subject_id=?",[r.id]);await c.query('UPDATE claims SET linked_lost_report_id=NULL WHERE linked_lost_report_id=?',[r.id]);await c.query('DELETE FROM notifications WHERE target_path=?',[`/app/report/${r.id}`]);await c.query('DELETE FROM reports WHERE id=?',[r.id]);}await c.query('DELETE FROM sessions WHERE expires_at<UTC_TIMESTAMP()');await c.query('DELETE FROM password_tokens WHERE expires_at<UTC_TIMESTAMP() OR consumed_at IS NOT NULL');await c.commit();for(const r of rr)if(r.image_path&&!r.image_path.startsWith('db-'))await fs.unlink(path.resolve(__dirname,'../uploads',path.basename(r.image_path))).catch(e=>console.warn('Photo cleanup warning:',e.message));console.log('Retention operation completed.');}catch(e){await c.rollback();throw e;}finally{await c.end()}
})().catch(e=>{console.error(e);process.exit(1)});
