// Pure quantity, colour snapshot, comparison, CSV and legacy action regression checks.
import assert from 'node:assert/strict';
import {initial,apply,normalize} from '../lib/operations';
import {skuClosingRows,countInput,colourComparison,exportSkuCount} from '../lib/sku-stock-taking';
const s=normalize(initial());
s.products.push({code:'TEST_COUNT',name:'TEST Count',category:'TEST',pack:10,colors:['Blue','Orange','Red'],colorApplicabilityConfirmed:true});
s.stock=[{code:'TEST_COUNT',color:'Blue',rack:'A-01',pcs:10},{code:'TEST_COUNT',color:'Blue',rack:'A-02',pcs:5},{code:'TEST_COUNT',color:'Red',rack:'A-01',pcs:5},{code:'TEST_COUNT',color:'Stored shade',rack:'A-01',pcs:2}];
s.loose=[{code:'TEST_COUNT',color:'Blue',pcs:999}];
normalize(s);
const rows=skuClosingRows(s,'TEST_COUNT');
assert.deepEqual(rows.map(r=>[r.color,r.snapshotPcs,r.systemAtCount]),[['Blue',15,15],['Orange',0,0],['Red',5,5],['Stored shade',2,2]]);
assert.deepEqual(countInput('','',10),{pcs:null});
for(const [a,b] of [['1',''],['','0'],[' ',' '],['-1','0'],['1.5','0'],['NaN','0'],['Infinity','0'],['1e2','0'],[true,0],[{},0],['9007199254740992',0],[100000001,0]])assert.equal(countInput(a,b,10).pcs,null);
assert.equal(countInput(100000000,0,10).pcs,1000000000);
assert.equal(countInput(100000000,1,10).pcs,null);
assert.deepEqual(rows.slice(0,3).map((r,i)=>colourComparison(r,[{bdl:'1',loosePcs:'2'},{bdl:'0',loosePcs:'4'},{bdl:'0',loosePcs:'5'}][i]).variance),[-3,4,0]);
const before=JSON.stringify({...s,stockTakes:undefined});
apply(s,{type:'stockTakeStart',mode:'sku-colour',code:'TEST_COUNT',date:'2024-02-29',counter:'TEST Counter'});
const take=s.stockTakes![0];
apply(s,{type:'stockTakeSave',takeId:take.id,counter:'TEST Counter',lines:[{id:take.rows[0].id,bdl:1,loosePcs:2}]});
assert.equal(JSON.stringify({...s,stockTakes:undefined}),before);
const csv=exportSkuCount(take);
assert.match(csv,/"Blue","1","5","15","1","2","12","-3","Shortage"/);
assert.match(csv,/"Orange","0","0","0","","","","","Not counted"/);
assert.match(csv,/"Physical count date","2024-02-29"/);
for(const name of ['=SUM(1,2)','+cmd','-cmd','@cmd']){
 const exported=exportSkuCount({...take,code:name,rows:[{...take.rows[0],color:name,countedBy:name}]});
 assert.ok(exported.includes('"\''+name.replace(/"/g,'""')+'"'));
}
const failedBefore=JSON.stringify(take);
assert.throws(()=>apply(s,{type:'stockTakeSave',takeId:take.id,counter:'TEST',lines:[{id:take.rows[1].id,bdl:0,loosePcs:4},{id:'foreign',bdl:0,loosePcs:0}]}));
assert.equal(JSON.stringify(take),failedBefore);
console.log('PASS pure snapshot across racks, zero/stored shades, loose exclusion, numeric validation, variance, CSV numeric negatives/blanks/formula safety and action atomicity');