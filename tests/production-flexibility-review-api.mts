// Independent production flexibility review: real built Worker, disposable D1 and actual operations browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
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
 const call=async(route:string,body?:any,cookie='',status=200)=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,status,route+' '+JSON.stringify(data).slice(0,250));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await call('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const read=async(cookie=admin)=>(await call('/api/state',undefined,cookie)).data;
 const fixture=(await read()).state;
 fixture.products=[{code:'TEST_A',name:'TEST Bucket',category:'TEST',pack:20,dealerRate:100,colors:['Blue','Orange','Mixed Color'],colorApplicabilityConfirmed:true},{code:'TEST_B',name:'TEST Assembly',category:'TEST',pack:20,dealerRate:100,colors:['Blue','Orange'],colorApplicabilityConfirmed:true}];
 fixture.stock=[];fixture.loose=[];fixture.logs=[];fixture.dispatch=[];fixture.dispatchPlans=[];fixture.productionPlans=[];
 fixture.orders=[{id:'TEST_L1',ref:'TEST_SO1',date:'2026-01-01',party:'TEST_PRIVATE',code:'TEST_A',color:'Blue',pcs:20,remaining:20,packedAt:20,grossPaise:200000,basicPaise:170000,taxPaise:30000}];
 const reset=async()=>db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(structuredClone(fixture))).run();
 await reset();
 const send=async(a:any,c=admin,status=200)=>call('/api/state',{...a,revision:(await read()).revision},c,status);
 const entry={type:'production',code:'TEST_A',color:'Blue',qty:7,date:'2026-01-01',operator:'TEST_Operator',machine:'TEST_Machine',shift:'Day',processReason:'TEST unavailable settings'};
 const unchanged=async(a:any,c=admin,status=400)=>{const before=await read();await send(a,c,status);assert.deepEqual(await read(),before)};
 const plan=async(singles:any={Blue:1},extra:any={})=>{await send({type:'productionPlan',code:'TEST_A',date:entry.date,singles,...extra});return (await read()).state.productionPlans[0]};
 let production='',packing='';
 await check('disposable staff auth, permissions and private projections',async()=>{
  for(const role of ['Production','Packing']){await call('/api/staff-admin',{action:'save',role,username:'test_'+role.toLowerCase(),password},admin);const c=(await call('/api/staff-auth',{action:'login',username:'test_'+role.toLowerCase(),password})).cookie;if(role==='Production')production=c;else packing=c;}
  await unchanged(entry,'',403);await unchanged(entry,packing,403);await unchanged({type:'packing',code:'TEST_A'},production,403);
  for(const c of [production,packing]){const s=(await read(c)).state;assert.equal(s.primaryDiscounts,undefined);assert.equal(s.dispatchPlans,undefined);assert.equal(s.products[0].dealerRate,undefined);assert.ok(!JSON.stringify(s).includes('TEST_PRIVATE'));assert.ok(!JSON.stringify(s).includes('grossPaise'));assert.ok(!JSON.stringify(s).includes('_id'));}
 });
 await check('invalid quantity and missing operator machine shift process reject atomically',async()=>{
  for(const qty of [0,-1,1.5,null,'',100000001,[],[1],{}, {value:1}])await unchanged({...entry,qty},production);
  for(const k of ['operator','machine','shift','processReason'])await unchanged({...entry,[k]:''},production);
 });
 await check('boolean quantity is rejected rather than converted to one PCS',async()=>{const before=await read();const r=await mf.dispatchFetch(base+'/api/state',{method:'POST',headers:{Origin:base,Cookie:production,'Content-Type':'application/json'},body:JSON.stringify({...entry,qty:true,revision:before.revision})});const after=await read();console.log('Boolean qty response='+r.status+'; persisted production PCS='+after.state.logs[0]?.pcs+'; revision delta='+(after.revision-before.revision));assert.equal(r.status,400);assert.deepEqual(after,before)});
 await check('draft cancelled and stale revision cannot bypass approval',async()=>{
  const p=await plan();await unchanged({...entry,planId:p.id},production);await unchanged({type:'releaseProductionPlan',planId:p.id},production,403);await send({type:'cancelProductionPlan',planId:p.id});await unchanged({...entry,planId:p.id},production);
  const before=await read();await call('/api/state',{...entry,revision:before.revision-1},production,409);assert.deepEqual(await read(),before);
 });
 await check('active plan optional, completed overproduction and linked packing preserve exact stock and order history',async()=>{
  await reset();const p=await plan();await send({type:'releaseProductionPlan',planId:p.id});await send(entry,production);let s=(await read()).state;assert.equal(s.productionPlans[0].rows[0].produced,0);assert.equal(s.loose[0].pcs,7);assert.equal(s.logs[0].planId,undefined);
  await send({...entry,planId:p.id,qty:30},production);s=(await read()).state;assert.equal(s.productionPlans[0].status,'Completed');assert.equal(s.productionPlans[0].packingRevisions?.length||0,0);
  await send({...entry,planId:p.id,qty:10},production);s=(await read()).state;const done=s.productionPlans[0];assert.equal(done.rows[0].target,20);assert.equal(done.rows[0].produced,40);assert.equal(done.packingRevisions[0].singles.Blue,2);
  const pack={type:'packing',code:'TEST_A',color:'Blue',qty:2,unit:'BDL',rack:'A-01',team:'TEST_Packing',productionPackingPlanId:p.id,packingRevisionId:done.packingRevisions[0].id};await send(pack,packing);s=(await read()).state;assert.equal(s.stock[0].pcs,40);assert.equal(s.loose[0].pcs,7);await unchanged(pack,packing);assert.deepEqual(s.orders,fixture.orders);
 });
 await check('BOM extra parts reserved first, no ready output before assembly, shortage atomic',async()=>{
  await reset();await send({type:'component',component:{code:'TEST_HANDLE',name:'TEST Handle',colors:['Common']}});await send({type:'assemblyBom',code:'TEST_B',lines:[{componentCode:'TEST_HANDLE',colorMode:'fixed',fixedColor:'Common',qty:1}]});
  await send({type:'componentEntry',code:'TEST_HANDLE',color:'Common',kind:'Opening Stock',qty:40});await send({type:'productionPlan',code:'TEST_B',date:entry.date,singles:{Blue:1}});const p=(await read()).state.productionPlans[0];await send({type:'releaseProductionPlan',planId:p.id});
  await unchanged({...entry,code:'TEST_B',planId:p.id,qty:41},production);await send({...entry,code:'TEST_B',planId:p.id,qty:40},production);let s=(await read()).state;assert.equal(s.componentStock[0].pcs,0);assert.equal(s.productionPlans[0].reserved[0].pcs,40);assert.equal(s.loose.length,0);
  await unchanged({type:'packing',code:'TEST_B',color:'Blue',qty:1,unit:'BDL',rack:'A-01',team:'TEST'},packing);
  await send({type:'assemblyComplete',planId:p.id,color:'Blue',qty:40,operator:'TEST',date:entry.date},production);s=(await read()).state;assert.equal(s.loose[0].pcs,40);assert.equal(s.productionPlans[0].packingRevisions[0].singles.Blue,2);
  await unchanged({...entry,code:'TEST_B',qty:1},production);await send({type:'componentEntry',code:'TEST_HANDLE',color:'Common',kind:'Opening Stock',qty:20});await send({...entry,code:'TEST_B',qty:20},production);s=(await read()).state;const auto=s.productionPlans[0];assert.equal(auto.rows[0].target,0);assert.equal(auto.rows[0].produced,20);assert.equal(s.loose[0].pcs,40);await send({type:'assemblyComplete',planId:auto.id,color:'Blue',qty:20,operator:'TEST'},production);s=(await read()).state;assert.equal(s.loose[0].pcs,60);assert.equal(s.productionPlans[0].packingRevisions[0].singles.Blue,1);
 });
 await check('mixed deferred revisions and manual omitted colour remain correct after GET',async()=>{
  await reset();let p=await plan({}, {mixedBdl:2,mix:{Blue:10,Orange:10}});await send({type:'releaseProductionPlan',planId:p.id});await send({...entry,planId:p.id,qty:40},production);let s=(await read()).state;assert.equal(s.productionPlans[0].packingRevisions?.length||0,0);await send({...entry,planId:p.id,color:'Orange',qty:20},production);s=(await read()).state;assert.equal(s.productionPlans[0].packingRevisions[0].mixedBdl,2);assert.equal(s.productionPlans[0].packingRevisions[0].singles.Blue,1);
  await reset();p=await plan({Blue:1,Orange:1});await send({type:'releaseProductionPlan',planId:p.id});await send({...entry,planId:p.id,qty:20},production);await send({type:'packingRevision',planId:p.id,mixedBdl:0,mix:{},singles:{Blue:1},reason:'TEST manual omission'},packing);await send({...entry,planId:p.id,color:'Orange',qty:20},production);assert.equal((await read()).state.productionPlans[0].packingRevisions.length,1);await send({...entry,planId:p.id,color:'Orange',qty:20},production);s=(await read()).state;assert.equal(s.productionPlans[0].packingRevisions.length,2);assert.equal(s.productionPlans[0].packingRevisions[1].singles.Orange,1);
 });
 await reset();const browserPlan=await plan();await send({type:'releaseProductionPlan',planId:browserPlan.id});
 const bundles=await build({entryPoints:['tests/dispatch-planning-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 server=createServer(async(req,res)=>{try{if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));}else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.end(fs.readFileSync(file));}else{res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}}catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 await check('actual production phone form and packing browser Worker D1',async()=>{const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_production_flexibility_iter22.py'],{stdio:'inherit',env:{...process.env,PRODUCTION_FIXTURE_URL:url.toString(),PRODUCTION_TEST_PASSWORD:password,PRODUCTION_ADMIN_COOKIE:admin,PRODUCTION_PLAN_ID:browserPlan.id}});child.on('exit',resolve)});assert.equal(code,0)});
 fs.writeFileSync('test_reports/production_review_api_iter22.json',JSON.stringify({results,failures},null,2));assert.equal(failures.length,0,failures.join('\n'));
}finally{server?.close();await mf.dispose()}