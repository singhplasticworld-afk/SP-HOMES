// Additional real disposable D1 tests for dependency guards, history, roles and CAS.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial,type State} from '../lib/operations';

const base=process.env.preview_endpoint!;assert.ok(base,'preview_endpoint required');
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const checks:Record<string,boolean>={},failures:string[]=[];
async function test(name:string,fn:()=>Promise<void>){try{await fn();checks[name]=true;console.log('PASS '+name)}catch(e){checks[name]=false;failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,1,?)').bind(JSON.stringify(initial())).run();
 const request=async(route:string,body?:unknown,cookie='')=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as {revision:number;state:State;error:string},cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await request('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 assert.ok(admin);
 const read=async()=>{const r=await request('/api/state',undefined,admin);assert.equal(r.status,200);return r.data as {revision:number,state:State}};
 const clean=await read(),color='TEST_RetireReview',code='TEST_REVIEW';
 clean.state.colors.push(color);
 clean.state.products.push({code,name:'TEST Review',category:'TEST',pack:10,colors:[color,'Blue','Mixed Color'],colorApplicabilityConfirmed:true,minByColorBdl:{},minByColor:{}});
 let revision=clean.revision;
 const fixture=async(patch:(s:State)=>void)=>{const state=structuredClone(clean.state);patch(state);revision++;await db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(revision,JSON.stringify(state)).run();return read()};
 const blocked=async(name:string,patch:(s:State)=>void,reason:RegExp)=>test(name,async()=>{const before=await fixture(patch);const r=await request('/api/state',{type:'deleteColor',color,revision:before.revision},admin);assert.equal(r.status,400);assert.match(r.data.error,reason);assert.deepEqual(await read(),before,'rejection must preserve entire persisted state/revision')});
 await blocked('pending orders',s=>s.orders.push({id:'TEST_ORDER',code,color,remaining:1}),/pending sales orders/);
 for(const status of ['Draft','Released'])for(const field of ['rows','mix','requirements','reserved'])await blocked(`production ${status} ${field}`,s=>s.productionPlans!.push({id:'TEST_PLAN',status,rows:[],mix:{},requirements:[],reserved:[],[field]:field==='mix'?{[color]:1}:[{color,pcs:1}]} as unknown as NonNullable<State['productionPlans']>[number]),/production plans/);
 for(const status of ['Draft','Submitted','Rejected','Approved'])await blocked('dispatch '+status,s=>s.dispatchPlans!.push({id:'TEST_DISPATCH',status,lines:[{code,color}]} as unknown as NonNullable<State['dispatchPlans']>[number]),/dispatch plans/);
 await blocked('applicable inner recipe',s=>{s.products.find(p=>p.code===code)!.innerStandard={pcsPerInner:10,innersPerBdl:1,mix:{[color]:5,Blue:5}}},/inner packing recipes/);
 await blocked('fixed component BOM',s=>{s.products[0].assemblyBom=[{componentCode:'TEST_PART',colorMode:'fixed',fixedColor:color,qty:1}]},/assembly standards/);
 await blocked('component stock',s=>s.componentStock!.push({code:'TEST_PART',color,pcs:1}),/component stock/);
 // Approved master imports can leave an old recipe referencing a non-applicable shade.
 await blocked('legacy non-applicable inner recipe',s=>{const p=s.products.find(p=>p.code===code)!;p.colors=['Blue','Mixed Color'];p.innerStandard={pcsPerInner:10,innersPerBdl:1,mix:{[color]:5,Blue:5}}},/inner packing recipes/);
 await test('safe delete preserves all historical arrays and retired inventory',async()=>{
  const before=await fixture(s=>{s.orders.push({id:'TEST_OLD',code,color,remaining:0,pcs:10});s.stock.push({code,color,rack:s.racks[0],pcs:20});s.loose.push({code,color,pcs:3});s.dispatch.push({id:'TEST_OLD_DISPATCH',code,color,pcs:10});s.logs.push({id:'TEST_LOG',code,color,pcs:10});s.stockTakes!.push({id:'TEST_COUNT',status:'Completed',rows:[{code,color,snapshotPcs:20}]} as unknown as NonNullable<State['stockTakes']>[number]);s.productionPlans!.push({id:'TEST_FINISHED',status:'Completed',rows:[{color}],mix:{},requirements:[],reserved:[]} as unknown as NonNullable<State['productionPlans']>[number]);s.dispatchPlans!.push({id:'TEST_FINISHED_DISPATCH',status:'Dispatched',lines:[{code,color}]} as unknown as NonNullable<State['dispatchPlans']>[number])});
  const r=await request('/api/state',{type:'deleteColor',color,revision:before.revision},admin);assert.equal(r.status,200);
  const after=await read();assert.ok(!after.state.colors.includes(color));assert.ok(!after.state.products.find(p=>p.code===code)!.colors.includes(color));
  for(const key of ['stock','loose','orders','dispatch','logs','stockTakes','productionPlans','dispatchPlans'] as const)assert.deepEqual(after.state[key],before.state[key],key+' history immutable');
  assert.deepEqual(await read(),after,'reload does not resurrect retired shade');
 });
 await test('simultaneous CAS deletes commit at most one mutation',async()=>{
  const before=await fixture(s=>s.colors.push('TEST_CAS_OTHER'));
  const results=await Promise.all([color,'TEST_CAS_OTHER'].map(c=>request('/api/state',{type:'deleteColor',color:c,revision:before.revision},admin)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const after=await read();assert.equal(after.revision,before.revision+1);assert.equal(after.state.colors.filter(c=>[color,'TEST_CAS_OTHER'].includes(c)).length,1);
 });
 await test('catalogue shade stays retired after repeated normalization and imports',async()=>{
  const before=await fixture(()=>{});
  assert.ok(before.state.colors.includes('Blue'));
  const r=await request('/api/state',{type:'deleteColor',color:'Blue',revision:before.revision},admin);assert.equal(r.status,200);
  for(let i=0;i<3;i++){const after=await read();assert.ok(!after.state.colors.includes('Blue'));assert.ok(after.state.products.every(p=>!p.colors.includes('Blue')));assert.equal(after.revision,before.revision+1)}
 });
 for(const role of ['Production','Packing','Dispatch'])await test(role+' cannot delete or forge Admin',async()=>{
  const username=('TEST_'+role).toLowerCase();
  await db.prepare('INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)').bind(role,username,salt,hash,'active',Date.now()).run();
  const login=await request('/api/staff-auth',{action:'login',username,password});assert.equal(login.status,200);const cookie=login.cookie;assert.ok(cookie);
  const before=await read(),r=await request('/api/state',{type:'deleteColor',color:'Blue',revision:before.revision,erpActor:{name:'Admin',role:'Admin'},role:'Admin'},cookie);
  assert.equal(r.status,403);assert.match(r.data.error,/restricted/);assert.deepEqual(await read(),before);
 });
}finally{await mf.dispose();fs.writeFileSync('test_reports/colour_review_api_iter17.json',JSON.stringify({checks,failures},null,2))}
if(failures.length)process.exitCode=1;