// Independent batch SID route/picker review: disposable real Worker/D1, no public writes or API mocks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {initial,normalize} from '../lib/operations';
import {emptyDiscountConfig,validateRule} from '../lib/discount-v2';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
const results:{name:string;passed:boolean;details:string}[]=[];
let resetCase:(()=>Promise<unknown>)|undefined;
async function check(name:string,fn:()=>unknown|Promise<unknown>){try{await resetCase?.();await fn();results.push({name,passed:true,details:''});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+': '+String(e))}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,83,?)').bind(JSON.stringify(initial())).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_A','test_a','TEST Buyer','000','Jaipur, Rajasthan',salt,hash,'active',Date.now()).run();
 const api=async(uri:string,body?:unknown,cookie='')=>{const r=await mf.dispatchFetch(base+uri,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie,dist=(await api('/api/distributor-auth',{action:'login',username:'test_a',password})).cookie;assert.ok(admin&&dist);
 await api('/api/state',undefined,admin);
 const snapshot=()=>db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>();
 const seeded=await snapshot(),s=JSON.parse(seeded.payload);s.discountV2=emptyDiscountConfig();
 for(let i=0;i<502;i++)s.products.push({id:'TEST_'+i,code:'TEST_'+String(i).padStart(3,'0'),name:'TEST '+(i<2?'Alpha':i<4?'Beta':'Bulk')+' Product '+i,category:i<2?'TEST_ALPHA':i<4?'TEST_BETA':'TEST_LARGE',pack:10,colors:['Blue','Red'],dealerRate:118});
 s.orders.push({id:'TEST_HISTORIC',ref:'TEST_HISTORIC',date:'2026-01-01',party:'TEST Buyer',code:'TEST_000',color:'Blue',pcs:10,remaining:10,basicPaise:100000,taxPaise:18000,grossPaise:118000});
 s.discountV2.rules.push(validateRule({type:'SID',code:'TEST_001',name:'TEST conflict',percent:3,status:'active',start:'2020-01-01',noExpiry:true},s,['TEST_A'],'TEST Admin'));
 Object.assign(s,normalize(s));await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(s)).run();
 const baseline=await snapshot(),raw=(code:string)=>({type:'SID',code,name:'TEST shared',percent:5,status:'inactive',start:'2026-01-01',end:'2026-12-31',noExpiry:false});
 const batch=(rules:any[],revision=baseline.revision)=>({action:'saveRuleBatch',revision,rules});
 const unchanged=async()=>assert.deepEqual(await snapshot(),baseline);
 resetCase=()=>db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(baseline.revision,baseline.payload).run();
 await check('anonymous distributor and forged owner-body denied without writes',async()=>{for(const cookie of ['',dist]){const r=await api('/api/discount-management',{...batch([raw('TEST_000'),raw('TEST_002')]),role:'owner',actor:'sphomes_admin',isOwner:true},cookie);assert.equal(r.status,403);assert.match(r.data.error,/Admin/)}await unchanged()});
 await check('invalid last row rolls back whole batch rule audit revision and masters',async()=>{const r=await api('/api/discount-management',batch([raw('TEST_000'),raw('TEST_MISSING')]),admin);assert.equal(r.status,400);assert.match(r.data.error,/TEST_MISSING/);await unchanged()});
 await check('duplicate exact and whitespace-normalized SKU rejected atomically',async()=>{for(const code of ['TEST_000',' TEST_000 ']){const r=await api('/api/discount-management',batch([raw('TEST_000'),raw(code)]),admin);assert.equal(r.status,400,'duplicate '+JSON.stringify(code)+' should reject, created='+r.data.created);await unchanged()}});
 await check('other types existing ids and size bounds rejected atomically',async()=>{for(const rules of [[raw('TEST_000')],[],Array.from({length:501},(_,i)=>raw('TEST_'+String(i).padStart(3,'0'))),[raw('TEST_000'),{...raw('TEST_002'),type:'DD'}],[raw('TEST_000'),{...raw('TEST_002'),id:s.discountV2.rules[0].id}]]){assert.equal((await api('/api/discount-management',batch(rules),admin)).status,400);await unchanged()}});
 await check('overlap at final item identifies conflicting code and rolls back',async()=>{const r=await api('/api/discount-management',batch([raw('TEST_000'),raw('TEST_001')].map(r=>({...r,status:'active'}))),admin);assert.equal(r.status,400);assert.match(r.data.error,/TEST_001.*Overlapping/);await unchanged()});
 await check('stale revision rejects whole batch409',async()=>{const r=await api('/api/discount-management',batch([raw('TEST_000'),raw('TEST_002')],baseline.revision-1),admin);assert.equal(r.status,409);assert.match(r.data.error,/changed/);await unchanged()});
 await check('two distinct SID rules audit once each and one revision persisted',async()=>{const r=await api('/api/discount-management',batch([raw('TEST_000'),raw('TEST_002')]),admin);assert.equal(r.status,200);assert.equal(r.data.created,2);assert.equal(r.data.revision,baseline.revision+1);const get=(await api('/api/discount-management',undefined,admin)).data;const added=get.settings.rules.filter((r:any)=>r.name==='TEST shared');assert.equal(new Set(added.map((r:any)=>r.id)).size,2);assert.deepEqual(added.map((r:any)=>[r.code,r.percent,r.start,r.end,r.status]),['TEST_000','TEST_002'].map(code=>[code,5,'2026-01-01','2026-12-31','inactive']));assert.equal(get.settings.audit.length,2);assert.ok(get.settings.audit.every((a:any)=>a.action==='Bulk create SID'&&a.before===null&&added.some((r:any)=>r.id===a.ruleId)));const current=JSON.parse((await snapshot()).payload);for(const key of Object.keys(s).filter(k=>k!=='discountV2'))assert.deepEqual(current[key],s[key],key)});
 // Each subsequent case restores only this disposable fixture's exact baseline.
 const restore=()=>db.prepare('UPDATE operations_state SET revision=?,payload=? WHERE id=1').bind(baseline.revision,baseline.payload).run();await restore();
 await check('500 current items accepted in one CAS with500 distinct rules and audits',async()=>{const r=await api('/api/discount-management',batch(Array.from({length:500},(_,i)=>raw('TEST_'+String(i).padStart(3,'0')))),admin);assert.equal(r.status,200,JSON.stringify(r.data).slice(0,200));assert.equal(r.data.created,500);const row=await snapshot(),saved=JSON.parse(row.payload);assert.equal(row.revision,baseline.revision+1);assert.equal(saved.discountV2.rules.length,s.discountV2.rules.length+500);assert.equal(saved.discountV2.audit.length,500);assert.equal(new Set(saved.discountV2.rules.map((r:any)=>r.id)).size,501)});await restore();
 await check('simultaneous batches one CAS winner no partial losing rows',async()=>{const r=await Promise.all([api('/api/discount-management',batch([raw('TEST_000'),raw('TEST_002')]),admin),api('/api/discount-management',batch([raw('TEST_003'),raw('TEST_004')]),admin)]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);const row=await snapshot(),saved=JSON.parse(row.payload);assert.equal(row.revision,baseline.revision+1);assert.equal(saved.discountV2.audit.length,2);assert.equal(saved.discountV2.rules.length,3)});await restore();
 fs.writeFileSync('test_reports/multi_sid_api_iter47.json',JSON.stringify(results,null,2));
 const bundles=await build({entryPoints:['tests/discount-v2-review-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text}</style><div id="root"></div><script>${bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text}</script>`;
 server=createServer(async(req,res)=>{try{
  if(req.url==='/__test_future'&&req.method==='POST'){const row=await snapshot(),future=JSON.parse(row.payload);future.products.push({id:'TEST_FUTURE',code:'TEST_FUTURE',name:'TEST Added After Scheme',category:'TEST_ALPHA',pack:10,colors:['Blue'],dealerRate:118});await db.prepare('UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1').bind(JSON.stringify(future)).run();res.writeHead(200,{'Content-Type':'application/json'});res.end('{}');}
  else if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);const response=await mf.dispatchFetch('http://'+req.headers.host+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};response.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});if(response.headers.getSetCookie().length)out['set-cookie']=response.headers.getSetCookie();res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));}
  else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.writeHead(200);res.end(fs.readFileSync(file));}
  else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_multi_sid_iter47.py'],{stdio:'inherit',env:{...process.env,DISCOUNT_FIXTURE_URL:url.toString(),DISCOUNT_FIXTURE_COOKIE:admin}});child.on('exit',resolve)});
 const final=JSON.parse((await snapshot()).payload);final.products=final.products.filter((p:any)=>p.code!=='TEST_FUTURE');for(const key of Object.keys(s).filter(k=>k!=='discountV2'))assert.deepEqual(normalize(final)[key as keyof ReturnType<typeof normalize>],s[key],key+' preserved through UI');assert.equal(final.discountV2.enabled,false);
 fs.writeFileSync('test_reports/multi_sid_preservation_iter47.json',JSON.stringify({all_non_discount_fields_preserved:true,existing_products_photos_orders_stock_unchanged:true,engine_enabled:false,future_product_created_only_in_disposable_fixture:true},null,2));
 assert.equal(code,0,'Browser failures');assert.equal(results.filter(r=>!r.passed).length,0,'API failures');
}finally{server?.close();await mf.dispose()}