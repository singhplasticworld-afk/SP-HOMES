// Dispatch lifecycle, real route permissions and production-demand checks; disposable D1 only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {productionSuggestions} from '../lib/production-demand';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const results:Record<string,boolean>={},failures:string[]=[];
let server:ReturnType<typeof createServer>|undefined;
const check=async(name:string,fn:()=>unknown|Promise<unknown>)=>{try{await fn();results[name]=true;console.log('PASS '+name)}catch(e){results[name]=false;failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 const call=async(route:string,body?:any,cookie='',status=200,extra:Record<string,string>={})=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...extra,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,status,route+' '+JSON.stringify(data).slice(0,300));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await call('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const read=async(cookie=admin)=>(await call('/api/state',undefined,cookie)).data;
 const fixture=(await read()).state;
 fixture.products=[{code:'TEST_A',name:'TEST Bucket',category:'TEST',pack:10,dealerRate:100,colors:['Blue','Red','Mixed Color'],colorApplicabilityConfirmed:true,assemblyBom:[],secretMarker:'TEST_MANUFACTURING_SECRET'}, {code:'TEST_B',name:'TEST Stool',category:'TEST',pack:20,dealerRate:50,colors:['Blue'],colorApplicabilityConfirmed:true}];
 fixture.orders=[{id:'TEST_L1',orderId:'TEST_O1',ref:'TEST_SO1',date:'2026-01-01',party:'TEST_PRIVATE_PARTY',contact:'000',code:'TEST_A',color:'Blue',pcs:20,remaining:20,packedAt:10,grossPaise:200000,basicPaise:170000,taxPaise:30000,discountPercent:15,remarks:'TEST original remarks'},{id:'TEST_L2',orderId:'TEST_O1',ref:'TEST_SO1',date:'2026-01-01',party:'TEST_PRIVATE_PARTY',code:'TEST_B',color:'Blue',pcs:20,remaining:20,packedAt:20,grossPaise:100000}];
 fixture.stock=[{code:'TEST_A',color:'Blue',rack:'A-01',pcs:7},{code:'TEST_A',color:'Blue',rack:'A-02',pcs:30},{code:'TEST_A',color:'Red',rack:'A-01',pcs:30},{code:'TEST_B',color:'Blue',rack:'A-01',pcs:30}];fixture.loose=[];fixture.logs=[];fixture.dispatch=[];fixture.dispatchPlans=[];fixture.productionPlans=[];
 const reset=async(patch:any={})=>db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify({...structuredClone(fixture),...patch})).run();
 const send=async(a:any,c=admin,status=200)=>call('/api/state',{...a,revision:(await read()).revision},c,status);
 const unchanged=async(a:any,c=admin,status=400)=>{const before=await read();await send(a,c,status);assert.deepEqual(await read(),before)};
 let dispatch='',production='',packing='';
 const draft=(lines=[{code:'TEST_A',color:'Blue',qty:2,unit:'BDL',rack:''}])=>({type:'saveDispatchPlan',orderKey:'order:TEST_O1',date:'2026-01-01',vehicle:'TEST Truck',notes:'TEST_INTERNAL_DISPATCH_NOTES',deliveryNote:'TEST_DN',lines});
 const plan=async()=>(await read()).state.dispatchPlans[0];
 const step=async(type:string,c=dispatch,extra:any={},status=200)=>{const p=await plan();return send({type,planId:p.id,expectedVersion:p.version,...extra},c,status)};
 const approved=async(lines?:any[])=>{await send(draft(lines),dispatch);await step('submitDispatchPlan');await step('approveDispatchPlan',admin)};
 await check('department create login logout disable and old-session invalidation',async()=>{
  for(const role of ['Dispatch','Production','Packing']){const username='test_'+role.toLowerCase();const d=(await call('/api/staff-admin',{action:'save',role,username,password},admin)).data;assert.equal(d.accounts.find((a:any)=>a.role===role).username,username);const auth=await call('/api/staff-auth',{action:'login',username,password});assert.equal(auth.data.account.role,role);if(role==='Dispatch')dispatch=auth.cookie;if(role==='Production')production=auth.cookie;if(role==='Packing')packing=auth.cookie;}
  const once=(await call('/api/staff-auth',{action:'login',username:'test_dispatch',password})).cookie;await call('/api/staff-auth',{action:'logout'},once);assert.equal((await call('/api/staff-auth',undefined,once)).data.account,null);
  await call('/api/staff-admin',{action:'disable',role:'Dispatch'},admin);assert.equal((await call('/api/staff-auth',undefined,dispatch)).data.account,null);await call('/api/staff-auth',{action:'login',username:'test_dispatch',password},'',401);await call('/api/staff-admin',{action:'save',role:'Dispatch',username:'test_dispatch',password},admin);dispatch=(await call('/api/staff-auth',{action:'login',username:'test_dispatch',password})).cookie;
 });
 await reset();
 await check('real permission matrix denies forbidden actions and forged identities',async()=>{
  for(const c of ['',production,packing])for(const type of ['saveDispatchPlan','submitDispatchPlan','approveDispatchPlan','rejectDispatchPlan','cancelDispatchPlan','executeDispatchPlan'])await unchanged({...draft(),type,erpActor:{name:'Admin',role:'Admin'},role:'Admin'},c,403);
  for(const type of ['approveDispatchPlan','rejectDispatchPlan','dispatch','dispatchBatch','order','orderBatch','product','minimums','manufacturingMaster'])await unchanged({...draft(),type,erpActor:{name:'Admin',role:'Admin'},role:'Admin'},dispatch,403);
  await send({...draft(),erpActor:{name:'FORGED',role:'Admin'},enteredBy:'FORGED'},dispatch);assert.deepEqual((await plan()).history.map((h:any)=>[h.actor,h.role]),[['test_dispatch','Dispatch']]);
 });
 await check('staff projections exclude financial dispatch and manufacturing secrets',async()=>{
  const d=(await read(dispatch)).state;assert.equal(d.products[0].dealerRate,undefined);assert.equal(d.products[0].secretMarker,undefined);assert.equal(d.orders[0].grossPaise,undefined);assert.equal(d.orders[0].discountPercent,undefined);assert.equal(d.manufacturing,undefined);assert.equal(d.primaryDiscounts,undefined);assert.deepEqual(d.attendanceEmployees,[]);
  for(const c of [production,packing]){const s=(await read(c)).state;assert.equal(s.dispatchPlans,undefined);assert.equal(JSON.stringify(s).includes('TEST_INTERNAL_DISPATCH_NOTES'),false);assert.equal(JSON.stringify(s.orders).includes('TEST_PRIVATE_PARTY'),false);assert.equal(JSON.stringify(s.orders).includes('grossPaise'),false);assert.ok(Array.isArray(s.productionSuggestions));}
 });
 await check('draft save reload immutable order inventory active uniqueness and audit snapshots',async()=>{
  const p=await plan(),s=(await read()).state;assert.equal(p.lines[0].pcs,20);assert.equal(p.notes,'TEST_INTERNAL_DISPATCH_NOTES');assert.equal(p.orderKey,'order:TEST_O1');assert.deepEqual(s.orders,fixture.orders);assert.deepEqual(s.stock,fixture.stock);await unchanged(draft(),dispatch);
  await send({...draft([{code:'TEST_A',color:'Red',qty:1,unit:'BDL',rack:'A-01'}]),planId:p.id,expectedVersion:p.version},dispatch);const edited=await plan();assert.equal(edited.version,2);assert.equal(edited.history[0].lines[0].color,'Blue');assert.equal(edited.lines[0].color,'Red');assert.equal(edited.lines[0].pcs,10);assert.deepEqual((await read()).state.orders,fixture.orders);
 });
 await check('invalid dispatch fields and quantities reject atomically',async()=>{
  await reset();for(const qty of [0,-1,1.5,'1.5',true,null,'','1e2',1000000001])await unchanged(draft([{code:'TEST_A',color:'Blue',qty,unit:'BDL',rack:''}] as any),dispatch);
  for(const lines of [[],[{code:'BAD',color:'Blue',qty:1,unit:'BDL'}],[{code:'TEST_A',color:'BAD',qty:1,unit:'BDL'}],[{code:'TEST_A',color:'Blue',qty:1,unit:'BAD'}],[{code:'TEST_A',color:'Blue',qty:10,unit:'PCS'}],[{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:'BAD'}],[{code:'TEST_A',color:'Blue',qty:1,unit:'BDL'},{code:'TEST_A',color:'Blue',qty:2,unit:'BDL'}]])await unchanged(draft(lines as any),dispatch);
  for(const date of ['', '0000-01-01','2026-02-30','2025-02-29','2026-13-01'])await unchanged({...draft(),date},dispatch);
 });
 await check('saved legacy partial PCS plan requires whole-BDL edit before approval and execution',async()=>{
  await reset();await send(draft(),dispatch);let before=await read(),legacy=structuredClone(before.state);legacy.dispatchPlans[0].lines[0].pcs=15;
  await db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(before.revision+1,JSON.stringify(legacy)).run();
  const p=await plan(),snapshot=await read();const result=await call('/api/state',{type:'submitDispatchPlan',planId:p.id,expectedVersion:p.version,revision:snapshot.revision},dispatch,400);assert.match(result.data.error,/partial PCS/);assert.deepEqual(await read(),snapshot);
  await send({...draft([{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:''}]),planId:p.id,expectedVersion:p.version},dispatch);assert.equal((await plan()).lines[0].pcs,10);await step('submitDispatchPlan');await step('approveDispatchPlan',admin);assert.deepEqual((await read()).state.orders,fixture.orders);
 });
 await check('reject requires reason then edit resubmit approval; edits reset Submitted and Approved',async()=>{
  await reset();await send(draft(),dispatch);await step('executeDispatchPlan',dispatch,{date:'2026-01-01'},400);await step('submitDispatchPlan');await step('rejectDispatchPlan',admin,{reason:''},400);await step('rejectDispatchPlan',admin,{reason:'TEST change quantities'});assert.equal((await plan()).status,'Rejected');assert.equal((await plan()).history.at(-1).reason,'TEST change quantities');
  await step('submitDispatchPlan');let p=await plan();await send({...draft(),planId:p.id,expectedVersion:p.version},dispatch);assert.equal((await plan()).status,'Draft');await step('submitDispatchPlan');await step('approveDispatchPlan',admin);p=await plan();assert.equal(p.approvedBy,'Admin');await send({...draft(),planId:p.id,expectedVersion:p.version},dispatch);assert.equal((await plan()).status,'Draft');assert.equal((await plan()).approvedBy,undefined);
 });
 await check('CAS revision and plan version leave whole state unchanged',async()=>{
  const before=await read(),p=await plan();await call('/api/state',{type:'submitDispatchPlan',planId:p.id,expectedVersion:p.version,revision:before.revision-1},dispatch,409);assert.deepEqual(await read(),before);await unchanged({type:'submitDispatchPlan',planId:p.id,expectedVersion:p.version-1},dispatch);
 });
 await check('actual dispatch stored lines atomic racks matching fulfilment extras unchanged finance idempotence',async()=>{
  await reset();await approved([{code:'TEST_A',color:'Blue',qty:3,unit:'BDL',rack:''},{code:'TEST_A',color:'Red',qty:1,unit:'BDL',rack:''}]);await step('executeDispatchPlan',dispatch,{date:'2026-01-01',lines:[{code:'TEST_B',color:'Blue',qty:9999,unit:'PCS'}],erpActor:{name:'FORGED',role:'Admin'}});let s=(await read()).state,p=await plan();assert.equal(p.status,'Dispatched');assert.equal(p.fulfilledPcs,20);assert.equal(p.extraPcs,20);assert.equal(s.stock.find((s:any)=>s.code==='TEST_A'&&s.color==='Blue'&&s.rack==='A-01').pcs,0);assert.equal(s.stock.find((s:any)=>s.code==='TEST_A'&&s.color==='Blue'&&s.rack==='A-02').pcs,7);assert.equal(s.orders[0].remaining,0);assert.equal(s.orders[1].remaining,20);assert.deepEqual(s.orders.map(({remaining,...r}:any)=>r),fixture.orders.map(({remaining,...r}:any)=>r));assert.equal(s.dispatch.reduce((n:number,r:any)=>n+r.pcs,0),40);assert.ok(s.dispatch.every((r:any)=>r.dispatchPlanId===p.id&&r.orderKey===p.orderKey&&r.enteredBy==='test_dispatch'));assert.ok(s.logs.every((r:any)=>r.department==='Dispatch'));const stock=structuredClone(s.stock),rows=structuredClone(s.dispatch);await step('executeDispatchPlan',dispatch,{date:'2026-01-01'});s=(await read()).state;assert.deepEqual(s.stock,stock);assert.deepEqual(s.dispatch,rows);await unchanged({...draft(),planId:p.id,expectedVersion:p.version},dispatch);
 });
 await check('substitution colour never fulfils original demand; partial allows subsequent linked plan',async()=>{
  await reset();await approved([{code:'TEST_A',color:'Red',qty:1,unit:'BDL',rack:''}]);await step('executeDispatchPlan',dispatch,{date:'2026-01-01'});assert.deepEqual((await read()).state.orders,fixture.orders);await send(draft([{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:''}]),dispatch);await step('submitDispatchPlan');await step('approveDispatchPlan',admin);await step('executeDispatchPlan',dispatch,{date:'2026-01-01'});assert.equal((await read()).state.orders[0].remaining,10);await send(draft(),dispatch);assert.equal((await read()).state.dispatchPlans.length,3);
 });
 await check('insufficient specific rack future date and changed order block atomically',async()=>{
  await reset();await approved([{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:'A-01'},{code:'TEST_B',color:'Blue',qty:1,unit:'BDL',rack:''}]);let p=await plan();await unchanged({type:'executeDispatchPlan',planId:p.id,expectedVersion:p.version,date:'2026-01-01'},dispatch);await step('cancelDispatchPlan');await approved();p=await plan();await unchanged({type:'executeDispatchPlan',planId:p.id,expectedVersion:p.version,date:'9999-01-01'},dispatch);
  await send({type:'dispatch',order:'TEST_L1',rack:'A-01',qty:1,unit:'PCS',date:'2026-01-01'});p=await plan();await unchanged({type:'executeDispatchPlan',planId:p.id,expectedVersion:p.version,date:'2026-01-01'},dispatch);
 });
 await check('pack rack changes detected and cancelled plan locked with unchanged inventory',async()=>{
  await reset();await approved([{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:'A-01'}]);await send({type:'product',...fixture.products[0],editing:true,pack:12});let p=await plan();await unchanged({type:'executeDispatchPlan',planId:p.id,expectedVersion:p.version,date:'2026-01-01'},dispatch);const before=(await read()).state;await step('cancelDispatchPlan');assert.deepEqual((await read()).state.stock,before.stock);await unchanged({type:'submitDispatchPlan',planId:p.id,expectedVersion:(await plan()).version},dispatch);
  await reset();await approved([{code:'TEST_A',color:'Blue',qty:1,unit:'BDL',rack:'A-01'}]);await send({type:'rack',old:'A-01',name:'TEST_RACK'});p=await plan();await unchanged({type:'executeDispatchPlan',planId:p.id,expectedVersion:p.version,date:'2026-01-01'},dispatch);
 });
 await check('production demand aggregate approved extras only safe sources mixed review and real staff suggestions',async()=>{
  await reset({stock:[],orders:[...fixture.orders,{...fixture.orders[0],id:'TEST_L3',orderId:undefined,ref:'TEST_LEGACY',party:'TEST_LEGACY_PRIVATE',pcs:10,remaining:10},{...fixture.orders[0],id:'TEST_L4',orderId:'TEST_MIXED',color:'Mixed Color',pcs:13,remaining:13}]});await approved([{code:'TEST_A',color:'Blue',qty:3,unit:'BDL',rack:''}]);let s=(await read(production)).state,row=s.productionSuggestions.find((r:any)=>r.code==='TEST_A'&&r.color==='Blue');assert.equal(row.demand,40);assert.equal(row.short,40);assert.equal(row.suggestedBdl,4);assert.ok(row.orderKeys.every((k:string)=>k.startsWith('line:')&&!k.includes('PRIVATE')));assert.equal(s.productionSuggestions.find((r:any)=>r.color==='Mixed Color').kind,'packing');assert.notDeepEqual(productionSuggestions(s),s.productionSuggestions);await step('cancelDispatchPlan');row=(await read(production)).state.productionSuggestions.find((r:any)=>r.code==='TEST_A'&&r.color==='Blue');assert.equal(row.demand,30);
 });
 await check('demand subtracts finished loose and unassembled target without double-counting output',async()=>{
  await reset({stock:[{code:'TEST_A',color:'Blue',rack:'A-01',pcs:5}],loose:[{code:'TEST_A',color:'Blue',pcs:5}],orders:[{...fixture.orders[0],remaining:100,pcs:100}]});await send({type:'productionPlan',code:'TEST_A',date:'2026-01-01',singles:{Blue:4}});let s=(await read()).state;assert.equal(productionSuggestions(s)[0].short,50);let p=s.productionPlans[0];await send({type:'releaseProductionPlan',planId:p.id});await send({type:'production',planId:p.id,code:'TEST_A',color:'Blue',qty:20,operator:'TEST',machine:'TEST',date:'2026-01-01',shift:'Day',processReason:'TEST no machine settings configured'});s=(await read()).state;const row=productionSuggestions(s)[0];assert.equal(row.loose,25);assert.equal(row.planned,20);assert.equal(row.short,50);
 });
 await check('linked shortage saves refs blocks covered stale targets edit and explicit manual switch',async()=>{
  await reset({stock:[]});const a={type:'productionPlan',code:'TEST_A',date:'2026-01-01',singles:{Blue:2},sourceMode:'shortage',sourceOrderKeys:['line:TEST_L1']};await send(a,production);let p=(await read()).state.productionPlans[0];assert.deepEqual(p.sourceOrderRefs,['TEST_SO1']);assert.deepEqual(p.sourceOrderKeys,['line:TEST_L1']);assert.equal((await read(production)).state.productionSuggestions.find((r:any)=>r.code==='TEST_A').short,0);await unchanged(a,production);await send({...a,planId:p.id,remarks:'TEST revised'},production);assert.equal((await read()).state.productionPlans[0].remarks,'TEST revised');await send({...a,sourceMode:'manual'},production);assert.equal((await read()).state.productionPlans[0].sourceMode,undefined);
 });
 await check('draft rejected and stale-approved extras excluded from production suggestions',async()=>{
  await reset({stock:[]});await send(draft([{code:'TEST_A',color:'Blue',qty:4,unit:'BDL',rack:''}]),dispatch);const demand=async()=>(await read(production)).state.productionSuggestions.find((r:any)=>r.code==='TEST_A'&&r.color==='Blue').demand;assert.equal(await demand(),20);await step('submitDispatchPlan');assert.equal(await demand(),20);await step('rejectDispatchPlan',admin,{reason:'TEST no extras'});assert.equal(await demand(),20);await step('submitDispatchPlan');await step('approveDispatchPlan',admin);assert.equal(await demand(),40);await send({type:'opening',code:'TEST_A',color:'Blue',qty:1,unit:'PCS',rack:'A-01'});await send({type:'dispatch',order:'TEST_L1',qty:1,unit:'PCS',rack:'A-01',date:'2026-01-01'});assert.equal(await demand(),19);
 });
 await reset();
 if(process.env.DISPATCH_TOUCH_REVIEW==='1'){
  const shades=Array.from({length:104},(_,i)=>`TEST_Shade_${i}`);
  fixture.products[0].colors.push(...shades);
  fixture.products.push({...fixture.products[1],code:'TEST_C',name:'TEST Other product'});
  fixture.orders.push(...shades.map((color,i)=>({...fixture.orders[0],id:`TEST_ZERO_${i}`,color,pcs:10,remaining:10})));
  await reset();
 }
 if(process.env.DISPATCH_REVIEW==='1'){
  await check('review PCS forged roles boundaries and legacy status gates are atomic',async()=>{
   for(const c of [admin,dispatch])await unchanged({...draft([{code:'TEST_A',color:'Blue',qty:10,unit:'PCS',rack:''}]),erpActor:{role:'Admin',name:'FORGED'},role:'Admin'},c);
   await send(draft([{code:'TEST_A',color:'Blue',qty:100000000,unit:'BDL',rack:''}]),dispatch);assert.equal((await plan()).lines[0].pcs,1000000000);
   await reset();await unchanged(draft([{code:'TEST_A',color:'Blue',qty:100000001,unit:'BDL',rack:''}]),dispatch);
   for(const status of ['Draft','Submitted','Approved']){
    await reset();await send(draft(),dispatch);const snapshot=await read(),legacy=structuredClone(snapshot.state),p=legacy.dispatchPlans[0];p.status=status;p.lines[0].pcs=15;p.orderSignature=JSON.stringify(legacy.orders.map((o:any)=>[o.id,o.code,o.color,o.pcs,o.remaining,o.packedAt]).sort((a:any,b:any)=>a[0].localeCompare(b[0])));
    await db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(snapshot.revision+1,JSON.stringify(legacy)).run();
    const action=status==='Draft'?'submitDispatchPlan':status==='Submitted'?'approveDispatchPlan':'executeDispatchPlan';await unchanged({type:action,planId:p.id,expectedVersion:p.version,date:'2026-01-01'},status==='Submitted'?admin:dispatch);
   }
   await reset();
  });
  const review=structuredClone(fixture);review.products[0].code='TEST_A';review.products[0].name='TEST Bucket';
  review.orders.push({...review.orders[0],id:'TEST_PARTIAL_LINE',orderId:'TEST_PARTIAL',ref:'TEST_PARTIAL',pcs:15,remaining:15}, {...review.orders[0],id:'TEST_DONE_LINE',orderId:'TEST_DONE',ref:'TEST_DONE',remaining:0}, {...review.orders[0],id:'TEST_LEGACY_LINE',orderId:'TEST_LEGACY',ref:'TEST_LEGACY'});
  await reset(review);await send({...draft(),orderKey:'order:TEST_LEGACY'},dispatch);const snap=await read();snap.state.dispatchPlans[0].lines[0].pcs=15;
  await db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(snap.revision+1,JSON.stringify(snap.state)).run();
 }
 if(process.env.DISPATCH_BROWSER==='1'){
  const bundles=await build({entryPoints:['tests/dispatch-planning-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
  server=createServer(async(req,res)=>{try{if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));}else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.end(fs.readFileSync(file));}else{res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}}catch(e){res.writeHead(500);res.end(String(e))}});
  await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
  await check('actual operations staff browser integrated Worker D1',async()=>{const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',[process.env.DISPATCH_TOUCH_REVIEW==='1'?'tests/e2e_dispatch_touch_iter20.py':process.env.DISPATCH_REVIEW==='1'?'tests/e2e_dispatch_bdl_review_iter18.py':'tests/e2e_dispatch_planning_iter15.py'],{stdio:'inherit',env:{...process.env,DISPATCH_FIXTURE_URL:url.toString(),DISPATCH_TEST_PASSWORD:password,DISPATCH_ADMIN_COOKIE:admin}});child.on('exit',resolve)});assert.equal(code,0)});
 }
 fs.writeFileSync(process.env.DISPATCH_REVIEW==='1'?'test_reports/dispatch_bdl_api_iter18.json':'test_reports/dispatch_planning_api_iter15.json',JSON.stringify({results,failures},null,2));assert.equal(failures.length,0,failures.join('\n'));
}finally{server?.close();await mf.dispose()}