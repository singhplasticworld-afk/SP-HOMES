// Actual /api/state worker routes against disposable D1; never modifies the public preview.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {NEW_PRIMARY_PRICE_VERSION} from '../lib/new-primary-pricing';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const failures:string[]=[],results:Record<string,boolean>={};
const check=async(name:string,fn:()=>unknown|Promise<unknown>)=>{try{await fn();results[name]=true;console.log('PASS '+name)}catch(e){results[name]=false;failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 for(const [role,user] of [['Production','test_production'],['Packing','test_packing']])await db.prepare('INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)').bind(role,user,salt,hash,'active',Date.now()).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D','test_dist','TEST Distributor','9876543210','TEST City',salt,hash,'active',Date.now()).run();
 const call=async(route:string,body?:any,cookie='',expected=200)=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,expected,route+' '+JSON.stringify(data).slice(0,250));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const login=async(route:string,username:string)=>(await call(route,{action:'login',username,password})).cookie;
 const admin=await login('/api/admin-auth','sphomes_admin'),packing=await login('/api/staff-auth','test_packing'),production=await login('/api/staff-auth','test_production'),dist=await login('/api/distributor-auth','test_dist');
 const read=async()=>(await call('/api/state',undefined,admin)).data;
 let current=await read();
 const fixture=current.state;
 fixture.products.push({code:'TEST_COUNT',name:'TEST Count',category:'TEST',pack:10,dealerRate:10,colors:['Blue','Orange','Red'],colorApplicabilityConfirmed:true},{code:'TEST_OTHER',name:'TEST Other',category:'TEST',pack:10,dealerRate:10,colors:['Blue'],colorApplicabilityConfirmed:true});
 fixture.stock=[{code:'TEST_COUNT',color:'Blue',rack:'A-01',pcs:10},{code:'TEST_COUNT',color:'Blue',rack:'A-02',pcs:5},{code:'TEST_COUNT',color:'Red',rack:'A-01',pcs:5}];
 fixture.loose=[{code:'TEST_COUNT',color:'Blue',pcs:999}];
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(fixture)).run();
 current=await read();
 const send=async(action:any,cookie=admin,status=200)=>{const now=await read();return call('/api/state',{...action,revision:now.revision},cookie,status)};
 const start={type:'stockTakeStart',mode:'sku-colour',code:'TEST_COUNT',date:'2024-02-29',counter:'TEST Admin'};
 const nonCounts=(s:any)=>{const {stockTakes,...rest}=s;return rest};
 const unchanged=async(action:any,cookie=admin,status=400)=>{const before=await read();await send(action,cookie,status);assert.deepEqual(await read(),before)};
 await check('anonymous distributor Production reject all count actions without writes',async()=>{
  for(const cookie of ['',production,dist])for(const type of ['stockTakeStart','stockTakeSave','stockTakeFinish','stockTakeAdd','stockTakeSync'])await unchanged({...start,type},cookie,403);
 });
 await check('invalid SKU/date/future/leap/calendar rejects atomically',async()=>{
  for(const patch of [{code:'TEST_MISSING'},{date:''},{date:'2025-02-29'},{date:'1900-02-29'},{date:'2024-04-31'},{date:'2024-13-01'},{date:'2024-1-01'},{date:'9999-12-31'},{date:'2024-02-30'}])await unchanged({...start,...patch});
 });
 const beforeStart=await read();
 await send({...start,rows:[{snapshotPcs:999,pack:999}],snapshotPcs:999,pack:999,systemAtCount:999});
 current=await read();let take=current.state.stockTakes[0];const id=take.id;
 const line=(color:string)=>take.rows.find((r:any)=>r.color===color).id;
 await check('Admin start persisted exact frozen Blue15 Orange0 Red5 pack10; no other state changed',()=>{
  assert.deepEqual(take.rows.map((r:any)=>[r.color,r.snapshotPcs,r.systemAtCount,r.pack]),[['Blue',15,15,10],['Orange',0,0,10],['Red',5,5,10]]);
  assert.deepEqual(nonCounts(current.state),nonCounts(beforeStart.state));
 });
 await check('duplicate start rejected, other SKU allowed, Packing identity overrides forgery',async()=>{
  await unchanged(start);
  await send({...start,code:'TEST_OTHER',counter:'FORGED',enteredBy:'FORGED'},packing);
  const saved=(await read()).state.stockTakes.find((t:any)=>t.code==='TEST_OTHER');assert.equal(saved.startedBy,'test_packing');
 });
 await check('invalid numbers/missing halves reject whole batches with no partial persistence',async()=>{
  for(const invalid of [-1,1.5,'NaN','Infinity',' ',null,true,{},'1e2',100000001,'9007199254740992'])await unchanged({type:'stockTakeSave',takeId:id,counter:'TEST',lines:[{id:line('Blue'),bdl:1,loosePcs:2},{id:line('Orange'),bdl:invalid,loosePcs:0}]});
  for(const partial of [{bdl:0},{loosePcs:0},{bdl:'',loosePcs:''},{bdl:100000000,loosePcs:1}])await unchanged({type:'stockTakeSave',takeId:id,counter:'TEST',lines:[{id:line('Blue'),...partial}]});
 });
 await check('duplicate/foreign lines, add/sync, partial finish and incomplete atomic save reject',async()=>{
  const blue={id:line('Blue'),bdl:1,loosePcs:2};
  for(const lines of [[blue,blue],[blue,{id:'TEST_foreign',bdl:0,loosePcs:0}]])await unchanged({type:'stockTakeSave',takeId:id,counter:'TEST',lines});
  for(const type of ['stockTakeAdd','stockTakeSync','stockTakeFinish'])await unchanged({type,takeId:id,code:'TEST_COUNT',color:'Orange',location:'A-01'});
  await unchanged({type:'stockTakeSave',takeId:id,counter:'TEST',complete:true,lines:[blue]});
 });
 await check('partial save GET/resume preserves blank versus explicit zero and all inventory',async()=>{
  const before=await read();
  await send({type:'stockTakeSave',takeId:id,counter:'FORGED',enteredBy:'FORGED',lines:[{id:line('Blue'),bdl:1,loosePcs:2,pack:999,snapshotPcs:999,systemAtCount:999}]},packing);
  current=await read();take=current.state.stockTakes.find((t:any)=>t.id===id);
  assert.equal(take.rows[0].countedBy,'test_packing');assert.equal(take.rows[0].systemAtCount,15);assert.equal(take.rows[0].pack,10);assert.equal(take.rows[0].bdl*10+take.rows[0].loosePcs-take.rows[0].snapshotPcs,-3);
  assert.equal(take.rows[1].bdl,undefined);assert.equal(take.status,'Open');assert.deepEqual(nonCounts(current.state),nonCounts(before.state));
 });
 await check('packing transfer dispatch and master changes do not alter captured snapshot/pack/colours',async()=>{
  const saved=structuredClone(take.rows);
  await send({type:'packing',code:'TEST_COUNT',color:'Blue',qty:1,unit:'BDL',rack:'A-01',team:'TEST',date:start.date});
  await send({type:'transfer',code:'TEST_COUNT',color:'Blue',qty:1,unit:'PCS',rack:'A-01',to:'A-02',date:start.date});
  await send({type:'order',code:'TEST_COUNT',color:'Blue',qty:1,unit:'BDL',party:'TEST Buyer',date:start.date,pricingVersion:NEW_PRIMARY_PRICE_VERSION});
  const order=(await read()).state.orders[0];
  await send({type:'dispatch',order:order.id,rack:'A-01',qty:1,unit:'BDL',date:start.date});
  const p=(await read()).state.products.find((p:any)=>p.code==='TEST_COUNT');
  await send({...p,type:'product',editing:true,pack:20,colors:[...p.colors,'Green']});
  take=(await read()).state.stockTakes.find((t:any)=>t.id===id);assert.deepEqual(take.rows,saved);
 });
 await check('stale revision409 leaves state unchanged',async()=>{
  const before=await read();await call('/api/state',{type:'stockTakeFinish',takeId:id,revision:before.revision-1},admin,409);assert.deepEqual(await read(),before);
 });
 await check('save plus complete atomic readback returns -3 +4 zero and keeps current inventory unchanged',async()=>{
  const before=await read();
  await send({type:'stockTakeSave',takeId:id,counter:'TEST Admin',complete:true,lines:[{id:line('Orange'),bdl:0,loosePcs:4},{id:line('Red'),bdl:0,loosePcs:5}]});
  current=await read();take=current.state.stockTakes.find((t:any)=>t.id===id);assert.equal(take.status,'Completed');assert.ok(take.completedAt);
  assert.deepEqual(take.rows.map((r:any)=>r.bdl*r.pack+r.loosePcs-r.snapshotPcs),[-3,4,0]);assert.deepEqual(nonCounts(current.state),nonCounts(before.state));
 });
 await check('completed edits refused, new same-SKU count allowed with explicit zeros and finish',async()=>{
  await unchanged({type:'stockTakeSave',takeId:id,counter:'TEST',lines:[{id:line('Blue'),bdl:0,loosePcs:0}]});
  await send(start);const next=(await read()).state.stockTakes[0];assert.notEqual(next.id,id);
  await send({type:'stockTakeSave',takeId:next.id,counter:'TEST',lines:next.rows.map((r:any)=>({id:r.id,bdl:0,loosePcs:0}))});
  await send({type:'stockTakeFinish',takeId:next.id});assert.equal((await read()).state.stockTakes[0].status,'Completed');
 });
 await check('year zero rejected as invalid physical calendar year',async()=>{await unchanged({...start,date:'0000-01-01'});});
 fs.writeFileSync('test_reports/sku_stock_api_iter12.json',JSON.stringify({results,failures},null,2));
 assert.equal(failures.length,0,failures.join('\n'));
}finally{await mf.dispose()}