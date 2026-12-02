require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
(async()=>{
  const c = await mysql.createConnection({ host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306), user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD, database: process.env.MYSQL_DATABASE, multipleStatements: true, serverPublicKey: process.env.MYSQL_HOST === 'database' && require('fs').existsSync(require('path').join(process.cwd(),'certs/mysql-public-key.pem')) ? require('fs').readFileSync(require('path').join(process.cwd(),'certs/mysql-public-key.pem'),'utf8') : undefined, ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
  await c.query(`CREATE TABLE IF NOT EXISTS schema_migrations (filename VARCHAR(150) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`);
  for(const file of fs.readdirSync(path.join(__dirname,'../db')).filter(f=>f.endsWith('.sql')).sort()){
    const [done]=await c.query('SELECT filename FROM schema_migrations WHERE filename=?',[file]);
    if(done.length){console.log('Already applied',file);continue;}
    await c.query(fs.readFileSync(path.join(__dirname,'../db',file),'utf8'));
    await c.query('INSERT INTO schema_migrations(filename) VALUES(?)',[file]);
    console.log('Applied',file);
  }
  await c.end();
})().catch(e=>{console.error(e);process.exit(1)});
