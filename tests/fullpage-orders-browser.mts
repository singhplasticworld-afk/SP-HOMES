// Real full-page browser saves through actual Worker routes in a disposable in-memory D1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const state=initial();state.products=[{code:'TEST_A',name:'TEST Bucket',category:'TEST',pack:10,dealerRate:100,colors:['Blue','Red'],colorApplicabilityConfirmed:true},{code:'TEST_B',name:'TEST Stool',category:'TEST',pack:20,dealerRate:50,colors:['Blue'],colorApplicabilityConfirmed:true}];
 state.stock=[{code:'TEST_A',color:'Blue',rack:'A-01',pcs:15}];
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_DIST','test_dist','TEST Distributor','000','TEST City',salt,hash,'active',Date.now()).run();
 const api=async(p:string,body?:unknown,cookie='',extra:Record<string,string>={})=>{const r=await mf.dispatchFetch(base+p,{headers:{Origin:base,...extra,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});const d=await r.json() as any;assert.equal(r.status,200,JSON.stringify(d));return {d,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const imported=(await api('/api/state',undefined,admin)).d.state;
 imported.products=state.products;imported.stock=state.stock;
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(imported)).run();
 const master=(await api('/api/primary-discounts',undefined,admin)).d;
 await api('/api/primary-discounts',{version:master.settings.version,settings:{...master.settings,enabled:true,distributorPercent:15,items:{TEST_A:{minPcs:20,percent:5}}}},admin);
 await api('/api/sfa',{action:'createSalesman',distributorId:'TEST_DIST',username:'test_secondary',name:'TEST Secondary',phone:'000',territory:'TEST',password},admin);
 await api('/api/sfa',{action:'retailer',distributorId:'TEST_DIST',name:'TEST Secondary Shop',phone:'000',city:'TEST City',address:'TEST Street'},admin);
 await api('/api/company-sales',{action:'saveEmployee',name:'TEST Company',phone:'000',territory:'TEST',username:'test_company',password,assignments:['TEST_DIST'],policy:{salary:500,perKm:3,localDaily:100,outDaily:200,localFood:50,outFood:100,target:1,incentive:100,maxDiscount:10,basis:'booked'}},admin);
 const seller=(await api('/api/company-sales-auth',{action:'login',username:'test_company',password})).cookie;
 const employee={'X-SP-Company-Sales':'employee'},gps={lat:22.3,lon:73.2,accuracy:10},photo='data:image/jpeg;base64,'+fs.readFileSync('public/products/T507.jpeg').toString('base64');
 await api('/api/company-sales',{action:'start',consent:true,travel:'Local',odometer:100,gps,photo},seller,employee);
 await api('/api/company-sales',{action:'retailer',distributorId:'TEST_DIST',name:'TEST Company Shop',phone:'000',city:'TEST City',address:'TEST Street',gps,photo},seller,employee);
 const shop=(await api('/api/company-sales',undefined,seller,employee)).d.records.find((r:any)=>r.kind==='retailer'&&r.name==='TEST Company Shop');assert.ok(shop);
 await api('/api/company-sales',{action:'checkin',retailerId:shop.id,gps},seller,employee);
 const inventory=JSON.stringify((await api('/api/state',undefined,admin)).d.state.stock);
 const bundles=await build({entryPoints:['tests/fullpage-orders-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`;
 server=createServer(async(req,res)=>{try{
  if(req.url?.startsWith('/api/')){
   const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks);
   const origin='http://'+req.headers.host;const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);
   const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});
   const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
   res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));
  }else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){
   const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.writeHead(200);res.end(fs.readFileSync(file));
  }else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_fullpage_orders_iter14.py'],{stdio:'inherit',env:{...process.env,FULLPAGE_FIXTURE_URL:url.toString(),FULLPAGE_TEST_PASSWORD:password,FULLPAGE_ADMIN_COOKIE:admin}});child.on('exit',resolve)});
 assert.equal(JSON.stringify((await api('/api/state',undefined,admin)).d.state.stock),inventory,'Order flows must preserve inventory');
 assert.equal(code,0,'actual full-page browser checks failed');
 console.log('PASS actual saved full-page workflows and unchanged inventory; disposable D1 destroyed');
}finally{server?.close();await mf.dispose()}