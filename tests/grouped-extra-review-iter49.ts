// Additional grouped validation, atomicity, archive and India-date checks; disposable D1 only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {indiaDate,ruleStatus} from '../lib/discount-v2';
import {quoteV2} from '../lib/discount-v2-pricing';
export async function runExtra(h:any){
 const results:any[]=[];
 const hash=(value:any)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
 async function check(name:string,fn:()=>Promise<any>){await h.restore();try{const details=await fn();results.push({name,passed:true,details});console.log('PASS EXTRA '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL EXTRA '+name+': '+String(e))}}
 await check('expanded primitive rejects leave exact state hash unchanged',async()=>{
  const evidence=[];
  for(const patch of [{percent:'5'},{percent:null},{percent:{}},{status:true},{name:['TEST']},{name:true},{threshold:true,type:'QD'},{threshold:[],type:'QD'},{thresholdType:true,type:'QD',threshold:2},{noExpiry:'true'},{start:['2026-01-01']},{end:[]},{remarks:{}},{color:['Dark Blue'],type:'SKU'}]){
   const before=await h.snapshot(),r=await h.post('saveSchemeGroup',{scheme:h.raw(patch)}),after=await h.snapshot();evidence.push({patch,status:r.status,before:hash(before),after:hash(after)});assert.equal(r.status,400,JSON.stringify(patch));assert.deepEqual(after,before);
  }return evidence;
 });
 await check('group edits require a numeric primitive parent version',async()=>{
  const evidence=[];for(const version of [[1],true,'1']){await h.restore();const g=await h.saved(),before=await h.snapshot(),r=await h.post('saveSchemeGroup',{scheme:{...g,version,percent:9}});const after=await h.snapshot();assert.deepEqual(after,before);evidence.push({version,status:r.status,before:hash(before),after:hash(after)});}assert.ok(evidence.every(x=>x.status===400),JSON.stringify(evidence));return evidence;
 });
 await check('workbook parent updates require a numeric primitive version and stay atomic',async()=>{
  const g=await h.saved(),evidence=[];for(const version of [[1],true,'1']){const row={operation:'update',scheme:{...g,version,percent:9}},before=await h.snapshot(),preview=await h.post('previewSchemeBatch',{schemes:[row]});assert.equal(preview.status,200);assert.equal(preview.data.rejected,1);assert.deepEqual(await h.snapshot(),before);const save=await h.post('importSchemeBatch',{schemes:[row]});assert.equal(save.status,400);assert.deepEqual(await h.snapshot(),before);evidence.push({version,rejected:preview.data.rejected,status:save.status,hash:hash(before)})}return evidence;
 });
 await check('missing and malformed status versions reject without writes',async()=>{
  const g=await h.saved(),evidence=[];for(const version of [undefined,[1],true,'1',null]){const before=await h.snapshot(),r=await h.post('setSchemeStatus',{id:g.id,version,status:'active'});assert.equal(r.status,400);assert.deepEqual(await h.snapshot(),before);evidence.push({version,status:r.status,hash:hash(before)})}return evidence;
 });
 await check('duplicate import IDs and invalid final batch row preserve hashes',async()=>{
  const input=h.raw(),evidence=[];for(const schemes of [[{operation:'create',scheme:input},{operation:'create',scheme:input}],[{operation:'create',scheme:h.raw()},{operation:'create',scheme:h.raw({productCodes:['TEST_MISSING']})}]]){const before=await h.snapshot();const p=await h.post('previewSchemeBatch',{schemes});assert.equal(p.status,200);assert.ok(p.data.rejected>0);assert.deepEqual(await h.snapshot(),before);const r=await h.post('importSchemeBatch',{schemes});assert.equal(r.status,400);assert.deepEqual(await h.snapshot(),before);evidence.push({status:r.status,error:r.data.error,before:hash(before),after:hash(await h.snapshot())})}return evidence;
 });
 await check('inactive overlapping draft warns and active rejection preserves exact hash',async()=>{
  const g=await h.saved({status:'active'}),input={...g,id:undefined,version:undefined,requestId:crypto.randomUUID(),status:'inactive'},before=await h.snapshot(),p=await h.post('previewScheme',{scheme:input});assert.equal(p.status,200);assert.ok(p.data.conflicts.length);assert.deepEqual(await h.snapshot(),before);const draft=await h.post('saveSchemeGroup',{scheme:input});assert.equal(draft.status,200);const current=await h.snapshot(),r=await h.post('setSchemeStatus',{id:draft.data.scheme.id,version:1,status:'active'});assert.equal(r.status,400);assert.deepEqual(await h.snapshot(),current);return {conflicts:p.data.conflicts,status:r.status,before:hash(current),after:hash(await h.snapshot())};
 });
 await check('archive parent and linked children preserves historical snapshots',async()=>{
  const g=await h.saved({type:'QD',threshold:0,thresholdType:'>=',status:'active'}),before=JSON.parse((await h.snapshot()).payload),r=await h.post('setSchemeStatus',{id:g.id,version:g.version,status:'archived'});assert.equal(r.status,200);const d=await h.get(),archived=d.settings.groups[0];assert.equal(archived.status,'archived');assert.ok(d.settings.rules.filter((rule:any)=>rule.schemeId===g.id).every((rule:any)=>rule.status==='archived'&&rule.version===2));const archivedSnapshot=await h.snapshot();assert.deepEqual(JSON.parse(archivedSnapshot.payload).orders,before.orders);for(const [action,extra] of [['setSchemeStatus',{id:g.id,version:archived.version,status:'active'}],['saveSchemeGroup',{scheme:{...archived,status:'active'}}],['saveSchemeGroup',{scheme:{...archived,percent:9}}]] as const){const rejected=await h.post(action,extra);assert.equal(rejected.status,400,action);assert.deepEqual(await h.snapshot(),archivedSnapshot)}return {status:r.status,children:g.ruleIds.length,readOnly:true};
 });
 await check('future Item Master addition never inherits old category selection',async()=>{
  const g=await h.saved({categoryKeys:['TEST_ALPHA'],productCodes:['TEST_000'],status:'active',start:'2020-01-01',end:'',noExpiry:true});
  const original=await h.snapshot(),state=JSON.parse(original.payload),oldProduct=state.products.find((p:any)=>p.code==='TEST_000');
  assert.ok(oldProduct);state.products.push({...oldProduct,code:'TEST_FUTURE_001',name:'TEST future product in selected category'});
  await h.db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(state)).run();
  const current=await h.get();assert.equal(current.settings.groups.find((x:any)=>x.id===g.id).productCodes.includes('TEST_FUTURE_001'),false);
  const quotes=quoteV2(state,[{code:'TEST_000',color:'Dark Blue',pcs:10,pack:10,rate:118},{code:'TEST_FUTURE_001',color:'Dark Blue',pcs:10,pack:10,rate:118}],'TEST_A','2026-06-01');
  assert.equal(quotes[0].discountV2.sid,5);assert.equal(quotes[1].discountV2.sid,0);
  assert.deepEqual(state.orders,JSON.parse(original.payload).orders);
  return {existingSid:quotes[0].discountV2.sid,futureSid:quotes[1].discountV2.sid,recordedSkuCount:g.productCodes.length};
 });
 await check('India midnight leap holiday year-end status boundaries',async()=>{
  const fixtures=[['2026-12-31T18:29:59.999Z','2026-12-31'],['2026-12-31T18:30:00Z','2027-01-01'],['2028-02-28T18:30:00Z','2028-02-29'],['2028-02-29T18:30:00Z','2028-03-01'],['2026-01-25T18:30:00Z','2026-01-26'],['2026-08-14T18:30:00Z','2026-08-15']];
  for(const [at,expected] of fixtures)assert.equal(indiaDate(new Date(at)),expected);const rule:any={status:'active',start:'2026-01-26',end:'2026-01-26',noExpiry:false};assert.equal(ruleStatus(rule,'2026-01-25'),'scheduled');assert.equal(ruleStatus(rule,'2026-01-26'),'active');assert.equal(ruleStatus(rule,'2026-01-27'),'expired');return {fixtures,current:indiaDate()};
 });
 fs.writeFileSync('test_reports/grouped_extra_api_iter49.json',JSON.stringify(results,null,2));
 await h.restore();
}