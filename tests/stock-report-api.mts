// Actual worker/D1 multi-SKU report regression; ephemeral generated accounts, no live writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const results:Record<string,boolean>={},failures:string[]=[];
const check=async(name:string,fn:()=>unknown|Promise<unknown>)=>{try{await fn();results[name]=true;console.log('PASS '+name)}catch(e){results[name]=false;failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 for(const role of ['Packing','Production'])await db.prepare('INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)').bind(role,'test_'+role.toLowerCase(),salt,hash,'active',Date.now()).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D','test_dist','TEST Distributor','9876543210','TEST City',salt,hash,'active',Date.now()).run();
 const call=async(route:string,body?:any,cookie='',expected=200)=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,expected,route+' '+JSON.stringify(data).slice(0,200));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const login=async(route:string,username:string)=>(await call(route,{action:'login',username,password})).cookie;
 const admin=await login('/api/admin-auth','sphomes_admin'),packing=await login('/api/staff-auth','test_packing'),production=await login('/api/staff-auth','test_production'),dist=await login('/api/distributor-auth','test_dist');
 const read=async()=>(await call('/api/state',undefined,admin)).data;
 const fixture=(await read()).state;
 fixture.products=[{code:'TEST_A',name:'=TEST A',category:'TEST',pack:10,dealerRate:10,colors:['Blue','Orange','Red'],colorApplicabilityConfirmed:true},{code:'TEST_B',name:'TEST B',category:'TEST',pack:20,dealerRate:10,colors:['Blue'],colorApplicabilityConfirmed:true}];
 fixture.stock=[{code:'TEST_A',color:'Blue',rack:'A-01',pcs:10},{code:'TEST_A',color:'Blue',rack:'A-02',pcs:5},{code:'TEST_A',color:'Red',rack:'A-01',pcs:5}];fixture.loose=[{code:'TEST_A',color:'Blue',pcs:999}];
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(fixture)).run();
 const send=async(action:any,cookie=admin,status=200)=>call('/api/state',{...action,revision:(await read()).revision},cookie,status);
 const unchanged=async(action:any,cookie=admin,status=400)=>{const before=await read();await send(action,cookie,status);assert.deepEqual(await read(),before)};
 const other=(s:any)=>{const {stockTakes,...rest}=s;return rest};
 const start={type:'stockTakeStart',mode:'sku-report',code:'TEST_A',date:'2024-02-29',counter:'TEST Counter'};
 await check('invalid dates/modes reject atomically',async()=>{for(const patch of [{mode:'unknown'},{date:''},{date:'0000-01-01'},{date:'9999-12-31'},{date:'2025-02-29'},{date:'2024-02-30'},{date:'1900-02-29'},{code:'TEST_MISSING'}])await unchanged({...start,...patch});});
 const before=await read();await send({...start,status:'Completed',pack:999,snapshotPcs:999,skus:[{code:'FORGED',added:true}]});
 let t=(await read()).state.stockTakes[0];const id=t.id;
 const action=(type:string,patch:any={})=>({type,takeId:id,counter:'TEST Counter',...patch});
 const lines=(code:string)=>t.rows.filter((r:any)=>r.code===code).map((r:any)=>({id:r.id,bdl:0,loosePcs:r.color==='Blue'?12:r.color==='Orange'?4:5}));
 await check('start derives exact snapshot and ignores forged state',async()=>{assert.equal(t.status,'Open');assert.equal(t.skus[0].added,false);assert.deepEqual(t.rows.map((r:any)=>[r.color,r.snapshotPcs,r.pack]),[['Blue',15,10],['Orange',0,10],['Red',5,10]]);assert.deepEqual(other((await read()).state),other(before.state));});
 await check('anonymous distributor Production deny all six report actions',async()=>{for(const c of ['',production,dist])for(const type of ['stockTakeStart','stockTakeAdd','stockTakeSave','stockTakeFinish','stockTakeRemove','stockTakeSync'])await unchanged({...start,...action(type,{code:'TEST_A'})},c,403);});
 await check('one open report, duplicate SKU, pending capture/finish reject',async()=>{await unchanged(start);await unchanged(action('stockTakeAdd',{code:'TEST_A'}));await unchanged(action('stockTakeAdd',{code:'TEST_B'}));await unchanged(action('stockTakeFinish'));});
 await check('bad counts and incomplete foreign duplicate row sets reject atomically',async()=>{
  const good=lines('TEST_A');
  for(const bad of ['',-1,1.5,'NaN','Infinity',' ',null,true,{},'1e2',100000001,'9007199254740992'])await unchanged(action('stockTakeSave',{code:'TEST_A',commitSku:true,lines:good.map((l:any,i:number)=>i===1?{...l,bdl:bad}:l)}));
  for(const set of [good.slice(0,2),[good[0],good[0],good[2]],[good[0],{...good[1],id:'foreign'},good[2]],[{id:good[0].id,bdl:0},...good.slice(1)]])await unchanged(action('stockTakeSave',{code:'TEST_A',commitSku:true,lines:set}));
  await unchanged(action('stockTakeSave',{code:'TEST_A',lines:good}));
 });
 await send(action('stockTakeSave',{code:'TEST_A',commitSku:true,lines:lines('TEST_A').map((l:any)=>({...l,pack:999,snapshotPcs:999,status:'Completed'}))}),packing);
 t=(await read()).state.stockTakes[0];const frozen=structuredClone(t.rows),capture=t.skus[0].capturedAt;
 await check('Packing save identity server-enforced, whole SKU saved',()=>{assert.equal(t.skus[0].added,true);assert.ok(t.rows.every((r:any)=>r.countedBy==='test_packing'));assert.equal(t.rows[0].snapshotPcs,15);assert.equal(t.rows[0].pack,10);});
 await check('intervening real stock/master changes preserve first snapshot; new SKU captures later',async()=>{
  await send({type:'packing',code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:'A-01',team:'TEST',date:start.date});
  const p=(await read()).state.products.find((p:any)=>p.code==='TEST_A');await send({...p,type:'product',editing:true,pack:30});
  await send({type:'opening',code:'TEST_B',color:'Blue',rack:'A-01',qty:7,unit:'PCS',date:start.date});
  await new Promise(r=>setTimeout(r,20));await send(action('stockTakeAdd',{code:'TEST_B'}));t=(await read()).state.stockTakes[0];assert.deepEqual(t.rows.slice(0,3),frozen);assert.equal(t.skus[0].capturedAt,capture);assert.ok(t.skus[1].capturedAt>capture);assert.equal(t.rows[3].snapshotPcs,7);assert.equal(t.rows[3].pack,20);
 });
 const afterMoves=other((await read()).state);
 await send(action('stockTakeSave',{code:'TEST_B',commitSku:true,lines:lines('TEST_B')}));t=(await read()).state.stockTakes[0];
 await check('edit original uses captured pack and replaces without duplicate',async()=>{await send(action('stockTakeSave',{code:'TEST_A',commitSku:true,lines:lines('TEST_A')}));t=(await read()).state.stockTakes[0];assert.equal(t.skus.length,2);assert.equal(t.rows.length,4);assert.equal(t.skus[0].capturedAt,capture);assert.equal(t.rows[0].pack,10);});
 await check('CAS409 leaves all state unchanged',async()=>{const v=await read();await call('/api/state',{...action('stockTakeFinish'),revision:v.revision-1},admin,409);assert.deepEqual(await read(),v);});
 await check('remove only own SKU then restage, no inventory/log/order changes',async()=>{await send(action('stockTakeRemove',{code:'TEST_B'}),packing);t=(await read()).state.stockTakes[0];assert.equal(t.skus.length,1);assert.equal(t.rows.length,3);assert.deepEqual(other((await read()).state),afterMoves);await send(action('stockTakeAdd',{code:'TEST_B'}));t=(await read()).state.stockTakes[0];await send(action('stockTakeSave',{code:'TEST_B',commitSku:true,lines:lines('TEST_B')}));});
 await check('finish persists two SKUs; completed mutations denied',async()=>{await send(action('stockTakeFinish'));t=(await read()).state.stockTakes[0];assert.equal(t.status,'Completed');assert.equal(t.skus.length,2);assert.ok(t.completedAt);assert.deepEqual(other((await read()).state),afterMoves);for(const type of ['stockTakeSave','stockTakeAdd','stockTakeRemove','stockTakeFinish'])await unchanged(action(type,{code:'TEST_A',commitSku:true,lines:lines('TEST_A')}));});
 await check('last removal cancels empty draft and cancelled mutations reject',async()=>{await send(start,packing);const next=(await read()).state.stockTakes[0];assert.equal(next.startedBy,'test_packing');await send({type:'stockTakeRemove',takeId:next.id,code:'TEST_A',counter:'TEST'},packing);const saved=(await read()).state.stockTakes[0];assert.equal(saved.status,'Cancelled');assert.equal(saved.rows.length,0);await unchanged({type:'stockTakeAdd',takeId:next.id,code:'TEST_B',counter:'TEST'});});
 await check('report limits 100 SKUs 5000 rows and 500 colours reject atomically',async()=>{
  const state=(await read()).state;
  for(const [count,rows] of [[100,100],[10,5000]]){
   const big={id:'TEST_LIMIT',mode:'sku-report',date:start.date,createdAt:new Date().toISOString(),startedBy:'TEST',status:'Open',skus:Array.from({length:count},(_,i)=>({code:'TEST_LIMIT_'+i,name:'TEST',pack:1,capturedAt:new Date().toISOString(),added:true})),rows:Array.from({length:rows},(_,i)=>({id:'TEST_ROW_'+i,code:'TEST_LIMIT_0',name:'TEST',color:'Blue',location:'__SKU_TOTAL__',pack:1,snapshotPcs:0,bdl:0,loosePcs:0}))};
   await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify({...state,stockTakes:[big]})).run();await unchanged({type:'stockTakeAdd',takeId:big.id,code:'TEST_B',counter:'TEST'});
  }
  await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify({...state,stockTakes:[],products:[{...state.products[0],colors:Array.from({length:501},(_,i)=>'TEST_SHADE_'+i)}]})).run();await unchanged(start);
 });
 fs.writeFileSync('test_reports/stock_report_api_iter13.json',JSON.stringify({results,failures},null,2));assert.equal(failures.length,0,failures.join('\n'));
}finally{await mf.dispose()}