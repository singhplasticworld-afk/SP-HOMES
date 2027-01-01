// Legacy Primary booking, actual Worker routes and current read-only data in disposable D1 only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync,randomUUID} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {salesOrderDocument,commercialTotals} from '../lib/commercial-documents';
import {orderKey} from '../lib/order-groups';
const source=JSON.parse(fs.readFileSync(process.env.DISCOUNT_GATE_SOURCE!,'utf8'));
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(16).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const results:any[]=[];let server:any;
async function check(name:string,fn:()=>any){try{await fn();results.push({name,passed:true});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+' '+e)}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,?,?)').bind(source.revision,JSON.stringify(source.state)).run();
 const a=source.account,id=a.id;
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind(id,a.username,a.firm,a.contact,a.city,salt,hash,'active',a.created_at).run();
 for(const [table,rows] of [['tally_debtor_master',source.tally_master],['tally_debtor_links',source.tally_links]] as const)for(const row of rows){const keys=Object.keys(row);await db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).bind(...keys.map(k=>row[k])).run()}
 const api=async(uri:string,body?:any,cookie='',headers:any={})=>{const r=await mf.dispatchFetch(base+uri,{method:body===undefined?'GET':'POST',headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const auth=await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password}),admin=auth.cookie;assert.equal(auth.status,200);assert.ok(admin);
 const snap=()=>db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>();
 const state=async()=>JSON.parse((await snap()).payload);
 const put=(s:any)=>db.prepare('UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1').bind(JSON.stringify(s)).run();
 const fixture=(active=false)=>{const s=structuredClone(source.state);if(active){s.discountV2.enabled=true;s.discountV2.activationAt='2000-01-01T00:00:00Z'}return s};
 const lines=['Firoza Green','Orange','Blue'].map(color=>({code:'C310',color,qty:1,pack:288,dealerRate:29}));
 const body=(type:string,active=false,mapped=true)=>({type,date:new Date().toISOString().slice(0,10),party:'TEST_legacy57',remarks:'TEST_legacy57',...(mapped?{distributorId:id}:{}),pricingVersion:active?'PRIMARY_DISCOUNTS_V2':'PRIMARY_UNDISCOUNTED_V1',...(type==='order'?{...lines[2],unit:'BDL'}:{lines})});
 const post=async(payload:any)=>api('/api/state',{...payload,revision:(await snap()).revision},admin);
 const history=async(ref:string)=>{const r=await mf.dispatchFetch(base+'/api/commercial-pdf?kind=order&ref='+ref,{headers:{Cookie:admin}});assert.equal(r.status,200);const bytes=Buffer.from(await r.arrayBuffer());assert.ok(bytes.subarray(0,5).toString()==='%PDF-');return execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8'})};
 const histories:any={};for(const ref of ['SO6','SO7']){assert.ok(source.state.orders.some((o:any)=>o.ref===ref));histories[ref]=await history(ref)}
 for(const type of ['orderBatch','order'])await check('inactive '+type+' rejects409 DISCOUNT_NOT_ACTIVE with exact payload/revision unchanged',async()=>{await put(fixture());const before=await snap(),r=await post(body(type));assert.equal(r.status,409,JSON.stringify(r));assert.equal(r.data.code,'DISCOUNT_NOT_ACTIVE');assert.match(r.data.error,/activation is off/);assert.deepEqual(await snap(),before)});
 for(const type of ['orderBatch','order'])await check('active '+type+' creates one V2 order with simulator/cart/PDF snapshot parity',async()=>{
  await put(fixture(true));const before=await state(),r=await post(body(type,true));assert.equal(r.status,200,JSON.stringify(r));
  const saved=await state(),oldIds=new Set(before.orders.map((o:any)=>o.id)),created=saved.orders.filter((o:any)=>!oldIds.has(o.id));assert.equal(created.length,type==='order'?1:3);assert.equal(new Set(created.map((o:any)=>o.ref)).size,1);assert.equal(saved.lastSalesOrderSerial,before.lastSalesOrderSerial+1);
  assert.ok(created.every((o:any)=>o.discountV2?.dd===15&&o.pricingVersion==='PRIMARY_DISCOUNTS_V2'&&o.distributorId===id&&o.workflowVersion===1));
  assert.deepEqual(saved.orders.filter((o:any)=>oldIds.has(o.id)),before.orders);assert.deepEqual(saved.stock,before.stock);assert.deepEqual(saved.discountV2,before.discountV2);
  const selected=type==='order'?[lines[2]]:lines;
  const sim=await api('/api/discount-management/quote',{distributorId:id,lines:selected.map(l=>({code:l.code,color:l.color,pcs:l.qty*l.pack}))},admin),cart=await api('/api/primary-sales/cart',{distributorId:id,lines:selected},admin);
  assert.equal(sim.status,200);assert.equal(cart.status,200);const total=commercialTotals(salesOrderDocument(saved,orderKey(created[0])).lines);
  assert.deepEqual([total.basic,total.tax,total.unrounded,total.rounded],[sim.data.totals.basicPaise,sim.data.totals.taxPaise,sim.data.totals.grossPaise,cart.data.summary.payablePaise]);
  assert.equal(total.rounded,type==='order'?709900:2129800);
  const pdf=await history(r.data.orderRef);assert.match(pdf,/15%/);assert.ok(pdf.includes((total.rounded/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})));
  fs.writeFileSync('test_reports/legacy_financial_'+type+'_iter57.json',JSON.stringify({simulator:sim.data.totals,cart:cart.data.summary,saved:total},null,2));
  const read=await api('/api/state',undefined,admin);assert.equal(read.status,200);assert.deepEqual(read.data.state.orders,saved.orders);
 });
 for(const type of ['orderBatch','order'])await check('active '+type+' stale V1 and unmapped manual both reject atomically',async()=>{await put(fixture(true));for(const input of [{...body(type,true),pricingVersion:'PRIMARY_UNDISCOUNTED_V1'},body(type,true,false)]){const before=await snap(),r=await post(input);assert.equal(r.status,400,JSON.stringify(r));assert.match(r.data.error,input.distributorId?/pricing changed/:/mapped distributor/);assert.deepEqual(await snap(),before)}});
 await check('inactive manual owner V1 remains compatible for both legacy actions',async()=>{for(const type of ['orderBatch','order']){await put(fixture());const before=await state(),r=await post(body(type,false,false));assert.equal(r.status,200,JSON.stringify(r));const saved=await state(),created=saved.orders.filter((o:any)=>o.remarks==='TEST_legacy57');assert.equal(created.length,type==='order'?1:3);assert.ok(created.every((o:any)=>o.pricingVersion==='PRIMARY_UNDISCOUNTED_V1'&&!o.discountV2));assert.deepEqual(saved.stock,before.stock)}});
 await check('mobile distributor delegates inactive guard, active V2 and stale rejection',async()=>{
  const login=await api('/api/mobile/auth',{action:'login',realm:'distributor',username:a.username,password});assert.equal(login.status,200);assert.ok(login.data.token);const headers={Authorization:'Bearer '+login.data.token,'X-SP-Mobile-Realm':'distributor'};
  await put(fixture());const before=await snap(),blocked=await api('/api/mobile/sales',{requestId:randomUUID(),lines,pricingVersion:'PRIMARY_UNDISCOUNTED_V1'},'',headers);assert.equal(blocked.status,400,JSON.stringify(blocked));assert.equal(blocked.data.code,'DISCOUNT_NOT_ACTIVE');assert.deepEqual(await snap(),before);
  await put(fixture(true));const current=await snap(),stale=await api('/api/mobile/sales',{requestId:randomUUID(),lines,pricingVersion:'PRIMARY_UNDISCOUNTED_V1'},'',headers);assert.equal(stale.status,400);assert.equal(stale.data.code,'STALE_PRICING');assert.deepEqual(await snap(),current);
  const saved=await api('/api/mobile/sales',{requestId:randomUUID(),lines,pricingVersion:'PRIMARY_DISCOUNTS_V2',remarks:'TEST_mobile57'},'',headers);assert.equal(saved.status,200,JSON.stringify(saved));const got=await api('/api/mobile/sales',undefined,'',headers);assert.equal(got.status,200);assert.ok(got.data.history.some((h:any)=>h.ref===saved.data.ref));const rows=(await state()).orders.filter((o:any)=>o.remarks==='TEST_mobile57');assert.equal(rows.length,3);assert.ok(rows.every((o:any)=>o.discountV2.dd===15));assert.equal(new Set(rows.map((o:any)=>o.ref)).size,1);
 });
 await check('historical SO6/SO7 exact saved rows, workflow and PDF text remain frozen after active bookings',async()=>{const saved=await state();for(const ref of ['SO6','SO7']){const original=source.state.orders.filter((o:any)=>o.ref===ref);assert.deepEqual(saved.orders.filter((o:any)=>o.ref===ref),original);for(const row of original){const key=orderKey(row);assert.deepEqual(saved.primaryWorkflow?.orders[key],source.state.primaryWorkflow?.orders[key])}assert.equal(await history(ref),histories[ref])}});
 const bundle=await build({entryPoints:['tests/select-mobile-fixture-iter34.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text}</style><div id="root"></div><script>${bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text}</script>`;
 server=createServer(async(req:any,res:any)=>{try{if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const bytes=Buffer.concat(chunks),headers=new Headers();for(const [k,v]of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):String(v));const r=await mf.dispatchFetch('http://'+req.headers.host+req.url,{method:req.method,headers,...(bytes.length?{body:bytes}:{})});const out:any={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});if(r.headers.getSetCookie().length)out['set-cookie']=r.headers.getSetCookie();res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()))}else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}}catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address(),url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 for(const active of [false,true])await check('actual legacy Operations browser '+(active?'active':'inactive'),async()=>{await put(fixture(active));const before=await snap();const code=await new Promise(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_legacy_booking_iter57.py'],{stdio:'inherit',env:{...process.env,LEGACY_URL:url.toString(),LEGACY_ADMIN:admin,LEGACY_ACCOUNT:id,LEGACY_ACTIVE:String(active)}});child.on('exit',resolve)});assert.equal(code,0);assert.deepEqual(await snap(),before,'Preview-only browser must not write business state')});
 fs.writeFileSync('test_reports/legacy_booking_api_iter57.json',JSON.stringify(results,null,2));assert.ok(results.every(r=>r.passed),'Retain all real findings');
}finally{server?.close();await mf.dispose()}