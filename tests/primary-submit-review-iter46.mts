// All writes and fault injection are confined to generated, disposable Miniflare D1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync,randomUUID} from 'node:crypto';
import {createServer} from 'node:https';
import {spawn,execFileSync} from 'node:child_process';
import os from 'node:os';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {priceLine} from '../lib/pricing';
import {emptyDiscountConfig,validateRule} from '../lib/discount-v2';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
const certDir=fs.mkdtempSync(path.join(os.tmpdir(),'TEST_order_https_'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',path.join(certDir,'key.pem'),'-out',path.join(certDir,'cert.pem'),'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
const checks:{name:string;passed:boolean;details:string}[]=[];
async function check(name:string,fn:()=>unknown|Promise<unknown>){try{await fn();checks.push({name,passed:true,details:''});console.log('PASS '+name)}catch(e){checks.push({name,passed:false,details:String(e)});console.log('FAIL '+name+': '+String(e))}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,77,?)').bind(JSON.stringify(initial())).run();
 for(const id of ['TEST_A','TEST_B'])await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind(id,id.toLowerCase(),'TEST Buyer '+id,'000','Jaipur, Rajasthan',salt,hash,'active',Date.now()).run();
 const api=async(uri:string,body?:unknown,cookie='')=>{const r=await mf.dispatchFetch(base+uri,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const a=(await api('/api/distributor-auth',{action:'login',username:'test_a',password})).cookie,b=(await api('/api/distributor-auth',{action:'login',username:'test_b',password})).cookie;assert.ok(admin&&a&&b);
 const state=(await api('/api/state',undefined,admin)).data.state;
 state.products=[{code:'TEST_318',name:'TEST Mixed Bucket',category:'TEST',pack:25,dealerRate:318,colors:['Blue','Red'],colorApplicabilityConfirmed:true},{code:'TEST_OTHER',name:'TEST Other Bucket',category:'TEST',pack:25,dealerRate:318,colors:['Blue','Red'],colorApplicabilityConfirmed:true}];
 state.discountV2=emptyDiscountConfig();state.orders=[];state.lastSalesOrderSerial=4;
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(state)).run();
 const baseline=structuredClone(state);
 const lines=[{code:'TEST_318',color:'Blue',qty:20,pack:25,dealerRate:318},{code:'TEST_318',color:'Red',qty:21,pack:25,dealerRate:318}];
 const payload={requestId:randomUUID(),remarks:'',pricingVersion:'PRIMARY_UNDISCOUNTED_V1',lines};
 let receipt:any;
 await check('41 BDL mixed colour exact saved paise and empty remarks',async()=>{const r=await api('/api/distributor-order',payload,a);assert.equal(r.status,200,JSON.stringify(r.data));receipt=r.data;assert.equal(receipt.ref,'SO5');assert.equal(receipt.requestId,payload.requestId);assert.equal(receipt.lines.reduce((n:number,l:any)=>n+l.pcs,0),1025);assert.deepEqual(receipt.lines.map((l:any)=>[l.basicPaise,l.taxPaise,l.grossPaise]),lines.map(l=>{const p=priceLine(318,l.qty*25);return [p.basicPaise,p.taxPaise,p.grossPaise]}));assert.deepEqual(['basicPaise','taxPaise','grossPaise'].map(k=>receipt.lines.reduce((n:number,l:any)=>n+l[k],0)),[27622881,4972119,32595000]);});
 await check('same request preserves original receipt and snapshot',async()=>{assert.deepEqual((await api('/api/distributor-order',payload,a)).data,receipt);const s=(await api('/api/state',undefined,admin)).data.state;assert.equal(s.orders.filter((x:any)=>x.requestId===payload.requestId).length,2);assert.equal(s.lastSalesOrderSerial,5)});
 await check('changed lines and remarks both rejected409',async()=>{for(const change of [{lines:[{...lines[0],qty:19},lines[1]]},{remarks:'TEST_CHANGED'}]){const r=await api('/api/distributor-order',{...payload,...change},a);assert.equal(r.status,409);assert.match(r.data.error,/different items/)}});
 await check('own status, foreign status and admin chosen distributor',async()=>{assert.deepEqual((await api('/api/distributor-order?requestId='+payload.requestId,undefined,a)).data.receipt,receipt);assert.equal((await api('/api/distributor-order?requestId='+payload.requestId,undefined,b)).data.receipt,null);assert.equal((await api('/api/distributor-order?requestId='+payload.requestId+'&distributorId=TEST_A',undefined,b)).status,403);assert.deepEqual((await api('/api/distributor-order?requestId='+payload.requestId+'&distributorId=TEST_A',undefined,admin)).data.receipt,receipt);assert.equal((await api('/api/distributor-order?requestId='+payload.requestId)).status,401)});
 await check('history and admin state show same order',async()=>{const own=(await api('/api/distributor-order',undefined,a)).data.history.find((h:any)=>h.ref===receipt.ref);assert.deepEqual([own.bdl,own.grossPaise,own.lines],[41,32595000,2]);assert.equal((await api('/api/state',undefined,admin)).data.state.orders.filter((o:any)=>o.ref===receipt.ref).length,2)});
 await check('saved PDF is actual PDF',async()=>{const r=await mf.dispatchFetch(base+'/api/commercial-pdf?kind=order&ref='+receipt.ref,{headers:{Cookie:a}});assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/application\/pdf/);assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0,5).toString(),'%PDF-')});
 await check('invalid quantities sku colour and duplicate rows rejected with no serial consumption',async()=>{for(const changes of [{qty:0},{qty:-1},{qty:1.5},{qty:100001},{code:'MISSING'},{color:'MISSING'}]){const r=await api('/api/distributor-order',{...payload,requestId:randomUUID(),lines:[{...lines[0],...changes}]},a);assert.equal(r.status,400,JSON.stringify(r))}assert.equal((await api('/api/distributor-order',{...payload,requestId:randomUUID(),lines:[lines[0],lines[0]]},a)).status,400);assert.equal((await api('/api/state',undefined,admin)).data.state.lastSalesOrderSerial,5)});
 await check('simultaneous identical requests commit once',async()=>{const p={...payload,requestId:randomUUID()};const r=await Promise.all([api('/api/distributor-order',p,a),api('/api/distributor-order',p,a)]);for(const x of r)assert.ok([200,409].includes(x.status));const retry=await api('/api/distributor-order',p,a);assert.equal(retry.status,200);assert.equal((await api('/api/state',undefined,admin)).data.state.orders.filter((o:any)=>o.requestId===p.requestId).length,2)});
 await check('unexpected internal error is generic JSON',async()=>{const row=(await api('/api/state',undefined,admin)).data.state;const broken=structuredClone(row);broken.products[0].colors=null;await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(broken)).run();try{const r=await api('/api/distributor-order',{...payload,requestId:randomUUID()},a);assert.equal(r.status,500);assert.match(r.data.error,/could not be processed/);assert.ok(!/TypeError|includes|stack/i.test(r.data.error))}finally{await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(row)).run()}});
 const bundles=await build({entryPoints:['tests/fullpage-orders-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text}</style><div id="root"></div><script>${bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text}</script>`;
 server=createServer({key:fs.readFileSync(path.join(certDir,'key.pem')),cert:fs.readFileSync(path.join(certDir,'cert.pem'))},async(req,res)=>{try{
  if(req.url==='/__test_config'&&req.method==='POST'){
   const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const config=JSON.parse(Buffer.concat(chunks).toString()),s=(await api('/api/state',undefined,admin)).data.state;
   s.discountV2.enabled=!!config.active;s.discountV2.activationAt='2020-01-01T00:00:00Z';s.products[0].dealerRate=config.rate||318;s.discountV2.rules=[];
   if(config.active)for(const raw of [{type:'DD',percent:10},{type:'SID',percent:3,code:'TEST_318'},{type:'SKU',percent:2,code:'TEST_318',color:'Blue'},{type:'QD',percent:5,code:'TEST_318',threshold:40,thresholdType:'>'},{type:'FD',percent:7,state:'Rajasthan'}])s.discountV2.rules.push(validateRule({name:'TEST '+raw.type,start:'2020-01-01',noExpiry:true,status:'active',...raw} as any,s,['TEST_A','TEST_B'],'TEST Admin'));
   await db.prepare('UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1').bind(JSON.stringify(s)).run();res.writeHead(200,{'Content-Type':'application/json'});res.end('{}');return;
  }
  if(req.url?.startsWith('/api/')){
   const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);
   const r=await mf.dispatchFetch('https://'+req.headers.host+req.url,{method:req.method,headers,...(body.length?{body}:{})});
   const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));
  }else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.writeHead(200);res.end(fs.readFileSync(file))}
  else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){console.error(e);res.writeHead(500);res.end('TEST fixture failure')}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='https:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_primary_submit_iter46.py'],{stdio:'inherit',env:{...process.env,ORDER_FIXTURE_URL:url.toString(),ORDER_FIXTURE_PASSWORD:password,ORDER_FIXTURE_ADMIN:admin}});child.on('exit',resolve)});
 await check('stock dispatch and historic baseline unchanged',async()=>{const s=(await api('/api/state',undefined,admin)).data.state;for(const key of ['stock','loose','dispatch'])assert.deepEqual(s[key],baseline[key])});
 fs.writeFileSync('test_reports/primary_submit_api_iter46.json',JSON.stringify(checks,null,2));
 assert.equal(code,0,'Browser review found failures; see JSON');assert.equal(checks.filter(x=>!x.passed).length,0);
}finally{server?.close();await mf.dispose();fs.rmSync(certDir,{recursive:true,force:true})}