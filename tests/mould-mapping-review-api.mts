// Independent mapping review: real built Worker and disposable D1; no API/save mocks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {approvedMappings,mappingLabel} from '../lib/manufacturing';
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
 const call=async(route:string,body?:unknown,cookie='',status=200)=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,status,route+' '+JSON.stringify(data).slice(0,250));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await call('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const read=async()=>(await call('/api/state',undefined,admin)).data;
 const send=async(a:any,status=200)=>call('/api/state',{...a,revision:(await read()).revision},admin,status);
 const master=async(kind:string,record:any)=>send({type:'manufacturingMaster',kind,record});
 for(const id of ['TEST_M1','TEST_M2','TEST_M3'])await master('machines',{id,name:id+' Injection Machine',tonnage:150,hourlyCost:1234});
 for(const id of ['TEST_MO1','TEST_MO2'])await master('moulds',{id,name:id+' Shared Mould'});
 const original=await read();
 await check('legacy arbitrary mapping IDs and standards survive explicit migration',async()=>{
  const legacy=structuredClone(original.state);legacy.manufacturing.mappings=[{id:'TEST_LEGACY_ID',sku:'G513',machineId:'TEST_M1',mouldId:'TEST_MO1',approved:true,preferred:true}];legacy.manufacturing.standards=[{id:'TEST_LEGACY_ID',mappingId:'TEST_LEGACY_ID',cycleSec:30,cavities:2,parameters:{}}];
  await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(legacy)).run();
  assert.equal(approvedMappings((await read()).state,'G513')[0].id,'TEST_LEGACY_ID');
  await master('itemMoulds',{sku:'G513',mouldId:'TEST_MO1'});await master('mouldMachines',{mouldId:'TEST_MO1',machineIds:['TEST_M1','TEST_M2'],approved:true});
  const now=(await read()).state;assert.deepEqual(now.manufacturing.mappings,legacy.manufacturing.mappings);assert.deepEqual(now.manufacturing.standards,legacy.manufacturing.standards);
 });
 await check('new plan snapshots legacy standard and remains usable after replacement',async()=>{
  await send({type:'productionPlan',code:'G513',date:'2026-12-29',singles:{Blue:1},mappingId:'TEST_LEGACY_ID'});const plan=(await read()).state.productionPlans[0];assert.equal(plan.processStandard.cycleSec,30);
  await send({type:'releaseProductionPlan',planId:plan.id});await master('itemMoulds',{sku:'G513',mouldId:'TEST_MO2',replace:true});await master('mouldMachines',{mouldId:'TEST_MO1',machineIds:[],approved:true});
  await send({type:'production',code:'G513',color:'Blue',qty:1,operator:'TEST_Operator',planId:plan.id,shift:'Day',processReason:'TEST legacy snapshot'});
  const log=(await read()).state.logs[0];assert.equal(log.machine,'TEST_M1');assert.equal(log.mouldId,'TEST_MO1');assert.equal(log.processStandard.cycleSec,30);
 });
 await check('same machine may serve multiple moulds and mapping edits preserve business arrays',async()=>{
  const before=await read();for(const mouldId of ['TEST_MO1','TEST_MO2'])await master('mouldMachines',{mouldId,machineIds:['TEST_M1','TEST_M2'],approved:true});
  await master('itemMoulds',{sku:'G504',mouldId:'TEST_MO2'});const after=await read();
  for(const key of ['products','stock','orders','loose','logs','dispatch','productionPlans'])assert.deepEqual(after.state[key],before.state[key],key);
  assert.equal(approvedMappings(after.state,'G504').length,2);
 });
 await check('staff private machine cost and dealer price redacted and staff-mode header denies owner fallback',async()=>{
  for(const role of ['Production','Packing','Dispatch']){const username='test_review_'+role.toLowerCase();await call('/api/staff-admin',{action:'save',role,username,password},admin);const staff=(await call('/api/staff-auth',{action:'login',username,password})).cookie;const view=(await call('/api/state',undefined,staff)).data.state;
   assert.ok(view.products.every((p:any)=>p.dealerRate===undefined));assert.ok(!view.manufacturing||view.manufacturing.machines.every((m:any)=>m.hourlyCost===undefined));
   const before=await read();await call('/api/state',{type:'manufacturingMaster',kind:'mouldMachines',record:{mouldId:'TEST_MO1',machineIds:[],approved:true},erpActor:{name:'Admin',role:'Admin'},revision:before.revision},staff,403);assert.deepEqual(await read(),before);
  }
  const res=await mf.dispatchFetch(base+'/api/state',{headers:{Cookie:admin,'x-sp-portal':'staff'}});assert.equal(res.status,403);
 });
 await check('malformed IDs and approval/preferred failures reject with unchanged revision and data',async()=>{
  for(const record of [{mouldId:'UNKNOWN',machineIds:['TEST_M1'],approved:true},{mouldId:'TEST_MO1',machineIds:[null],approved:true},{mouldId:'TEST_MO1',machineIds:['TEST_M1'],preferredMachineId:'TEST_M3',approved:true},{mouldId:'TEST_MO1',machineIds:['TEST_M1'],approved:'true'}]){const before=await read();await send({type:'manufacturingMaster',kind:'mouldMachines',record},400);assert.deepEqual(await read(),before)}
 });
 await check('historical generated mapping label remains informative after removal',async()=>{
  await master('itemMoulds',{sku:'G504',mouldId:'TEST_MO1',replace:true});const mapping=approvedMappings((await read()).state,'G504')[0];
  await send({type:'productionPlan',code:'G504',date:'2026-12-29',singles:{Blue:1},mappingId:mapping.id});await master('itemMoulds',{sku:'G504',mouldId:'TEST_MO2',replace:true});await master('mouldMachines',{mouldId:'TEST_MO1',machineIds:[],approved:true});
  const current=(await read()).state;assert.ok(mappingLabel(current,mapping.id).includes('TEST_M1'),'old plan is labelled '+mappingLabel(current,mapping.id)+' although its machine/mould snapshot is retained');
 });
 // Fresh UI fixture removes only this disposable instance's TEST mapping data, never public data.
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(original.state)).run();
 const bundles=await build({entryPoints:['tests/dispatch-planning-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 server=createServer(async(req,res)=>{try{if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));}else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){res.writeHead(404);res.end();}else{res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}}catch{res.writeHead(500);res.end('Fixture proxy failed')}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 await check('actual mapping UI save reopen reload via real Worker D1',async()=>{const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_mapping_review_iter29.py'],{stdio:'inherit',env:{...process.env,MAPPING_FIXTURE_URL:url.toString(),MAPPING_ADMIN_COOKIE:admin}});child.on('exit',resolve)});assert.equal(code,0)});
 fs.writeFileSync('test_reports/mapping_api_iter29.json',JSON.stringify({results,failures},null,2));assert.equal(failures.length,0,failures.join('\n'));
}finally{server?.close();await mf.dispose()}