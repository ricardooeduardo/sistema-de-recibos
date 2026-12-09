const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {PDFDocument}=require('pdf-lib');
const {receiptInput}=require('../server/validation.cjs');
const api=require('../server/api.cjs');
const id='11111111-1111-4111-8111-111111111111';
const category='22222222-2222-4222-8222-222222222222';
const base={id,employee_id:id,period:'2026-12-01',received_on:'2026-12-09',kind:'external',category_id:category,document_title:'Holerite',pdf:Buffer.from('%PDF-1.7\n').toString('base64')};
test('external document requires category and title without a payment amount',()=>{
 assert.equal(receiptInput(base).amount_cents,null);
 for(const change of [{category_id:''},{document_title:''},{document_title:'a'.repeat(181)},{pdf:Buffer.from('not a pdf').toString('base64')}])assert.throws(()=>receiptInput({...base,...change}));
});
async function fixture({categoryExists=true,existing=null}={}) {
 const pdf=await PDFDocument.create();pdf.addPage();const payload={...base,pdf:Buffer.from(await pdf.save()).toString('base64'),status:'draft'};
 let insert,uploads=0;
 const db={from(table){const q={select(){return q;},eq(){return q;},insert(value){insert=value;return q;},async maybeSingle(){return {data:table==='receipts'?existing:categoryExists?{id:category}:null};},async single(){return {data:table==='employees'?{id,full_name:'TESTE',cpf:'12345678900',job_title:'CLT'}:insert};}};return q;},storage:{from(){return {async upload(){uploads++;return {};},async remove(){return {};}};}}};
 const exported={};
 vm.runInThisContext('(function(require,exports,Buffer){'+fs.readFileSync('netlify/functions/receipts.cjs','utf8')+'\n})')(name=>name==='../../server/api.cjs'?{...api,authenticate:async(event,adminOnly)=>{assert.equal(adminOnly,true);return {db,user:{id}};}}:name==='../../server/validation.cjs'?require('../server/validation.cjs'):require(name),exported,Buffer);
 return {call:()=>exported.handler({httpMethod:'POST',body:JSON.stringify(payload)}),getInsert:()=>insert,uploads:()=>uploads,payload};
}
test('external upload goes directly to sent and uses the selected category',async()=>{
 const f=await fixture();const response=await f.call();assert.equal(response.statusCode,201);assert.equal(f.getInsert().status,'sent');assert.equal(f.getInsert().category_id,category);assert.equal(f.getInsert().amount_cents,null);assert.ok(f.getInsert().sent_at);assert.equal(f.uploads(),1);
 const retry=await fixture({existing:f.getInsert()});retry.payload.pdf=f.payload.pdf;
 assert.equal((await retry.call()).statusCode,200);assert.equal(retry.uploads(),0);
 retry.payload.document_title='Outro';assert.equal((await retry.call()).statusCode,400);
});
test('unknown category is rejected before storing the file',async()=>{
 const f=await fixture({categoryExists:false});assert.equal((await f.call()).statusCode,400);assert.equal(f.uploads(),0);
});
