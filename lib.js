const crypto = require('crypto');
const CATEGORY = ['Electronics','Books & Stationery','ID Cards','Keys','Bags','Clothing','Accessories','Other'];
const LOCATIONS = ['Central Library','Main Block','Academic Block','Computer Lab','Cafeteria','Auditorium','Sports Ground','Hostel','Campus Shuttle Stop','Security Office','Other'];
function err(message,status=400){ const e = new Error(message);e.status=status;return e; }
function clean(v,max){return typeof v==='string'?v.trim().slice(0,max+1):'';}
function indiaToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replace(/\//g,'-');}
function validateReport(b){
 const value={kind:clean(b.kind,10),title:clean(b.title,120),category:clean(b.category,60),category_other:clean(b.category_other,80),incident_date:clean(b.incident_date,10),incident_time:clean(b.incident_time,5),location:clean(b.location,80),location_other:clean(b.location_other,120),description:clean(b.description,1200),private_detail:clean(b.private_detail,1200),custody:clean(b.custody,20),desk_location:clean(b.desk_location,120)};
 if(!['lost','found'].includes(value.kind)) throw err('Select lost or found.');
 for(const [field,max] of [['title',120],['description',1200],['private_detail',1200]]) if(!value[field]||value[field].length>max)throw err(`Enter valid ${field.replace('_',' ')} (maximum ${max} characters).`);
 if(!CATEGORY.includes(value.category)) throw err('Select a valid category.');
 if(value.category==='Other'&&(!value.category_other||value.category_other.length>80))throw err('Specify the other category.');
 if(!LOCATIONS.includes(value.location)) throw err('Select a campus location.');
 if(value.location==='Other'&&(!value.location_other||value.location_other.length>120))throw err('Specify the campus location.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value.incident_date)||!Number.isFinite(Date.parse(`${value.incident_date}T00:00:00Z`))||new Date(`${value.incident_date}T00:00:00Z`).toISOString().slice(0,10)!==value.incident_date||value.incident_date>indiaToday())throw err('Choose a valid incident date that is not in the future.');
 if(value.incident_time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.incident_time))throw err('Enter time in HH:MM format.');
 if(value.kind==='found'){
  if(!['finder','security'].includes(value.custody))throw err('Select who has the found item.');
  if(value.custody==='security'&&!value.desk_location)throw err('Enter the security desk location.');
 }else {value.custody=null;value.desk_location=null;}
 return value;
}
function newRef(prefix){return prefix+'-'+Date.now().toString(36).toUpperCase()+'-'+crypto.randomBytes(4).toString('hex').toUpperCase();}
function token(){return crypto.randomBytes(32).toString('hex')}
function hash(v){return crypto.createHash('sha256').update(v).digest('hex')}
function detectImage(b){if(!b||b.length<12)return null;if(b.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff])))return 'image/jpeg';if(b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'image/webp';return null;}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
module.exports={CATEGORY,LOCATIONS,err,clean,indiaToday,validateReport,newRef,token,hash,detectImage,csvCell};
