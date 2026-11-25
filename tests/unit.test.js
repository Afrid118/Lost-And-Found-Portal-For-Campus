'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateReport,detectImage,csvCell,hash,indiaToday,CATEGORY,LOCATIONS}=require('../lib');
const base=()=>({kind:'lost',title:'Scientific calculator',category:'Electronics',incident_date:indiaToday(),location:'Central Library',description:'Dark grey cover and blue trim',private_detail:'Small signature beneath back cover'});
test('lost and found validation retains legitimate report data',()=>{
 const r=validateReport(base());assert.equal(r.kind,'lost');assert.equal(r.private_detail,base().private_detail);assert.equal(r.custody,null);
 const found=validateReport({...base(),kind:'found',custody:'finder'});assert.equal(found.custody,'finder');
});
test('future incident date rejected',()=>assert.throws(()=>validateReport({...base(),incident_date:'2099-01-01'}),/future/));
test('invalid real calendar day rejected',()=>assert.throws(()=>validateReport({...base(),incident_date:'2026-02-30'}),/valid incident/));
test('Other category and location require custom fields',()=>{
 assert.throws(()=>validateReport({...base(),category:'Other'}),/other category/);
 assert.throws(()=>validateReport({...base(),location:'Other'}),/campus location/);
 assert.equal(validateReport({...base(),category:'Other',category_other:'Lab Equipment'}).category_other,'Lab Equipment');
});
test('found items handed to security require a desk',()=>{
 assert.throws(()=>validateReport({...base(),kind:'found',custody:'security'}),/desk/);
 assert.equal(validateReport({...base(),kind:'found',custody:'security',desk_location:'Main Gate'}).desk_location,'Main Gate');
});
test('photo type sniffing from file headers',()=>{
 assert.equal(detectImage(Buffer.from('89504e470d0a1a0a00000000','hex')),'image/png');
 assert.equal(detectImage(Buffer.from('ffd8ff000000000000000000','hex')),'image/jpeg');
 assert.equal(detectImage(Buffer.from('RIFF0000WEBPxxxx')),'image/webp');
 assert.equal(detectImage(Buffer.from('GIF89a is not allowed')) ,null);
 assert.equal(detectImage(Buffer.from('<script>alert(1)</script>')),null);
});
test('CSV formulas are not allowed to execute in spreadsheet applications',()=>{
 assert.equal(csvCell('=HYPERLINK("evil")'),'"\'=HYPERLINK(""evil"")"');
 assert.equal(csvCell('Safe title'),'"Safe title"');
});
test('category and campus location lists include Other',()=>{
 assert(CATEGORY.includes('Other'));assert(LOCATIONS.includes('Other'));
});
test('one-way token hash is deterministic without leaking original token',()=>{
 assert.equal(hash('ABC'),hash('ABC'));assert.notEqual(hash('ABC'),'ABC');
});
