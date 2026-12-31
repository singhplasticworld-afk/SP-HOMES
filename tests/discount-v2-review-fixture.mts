// Ephemeral Worker/D1 fixture for independent API negatives and actual component browser review.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {emptyDiscountConfig,validateRule} from '../lib/discount-v2';
import {quoteV2,freightQuote} from '../lib/discount-v2-pricing';

const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
const results:{name:string;passed:boolean;details:string}[]=[];
async function check(name:string,fn:()=>unknown|Promise<unknown>){try{await fn();results.push({name,passed:true,details:''});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+': '+String(e))}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const state=initial();state.discountV2=emptyDiscountConfig();(state as any).discountArchive={archivedAt:new Date().toISOString(),settings:{enabled:false}};
 const product={id:'TEST_PRODUCT',code:'TEST_PRODUCT',name:'TEST Product',category:'TEST',colors:['Blue','Red'],pack:10,dealerRate:118,gstRate:5};state.products.unshift(product);
 const add=(raw:any)=>state.discountV2!.rules.push(validateRule({name:'TEST Rule',start:'2020-01-01',noExpiry:true,status:'active',...raw},state,['TEST_A','TEST_B'],'TEST Admin'));
 add({type:'DD',percent:15});add({type:'FD',percent:7,state:'Rajasthan',start:'2100-01-01'});
 await db.prepare('INSERT INTO operations_state VALUES(1,70,?)').bind(JSON.stringify(state)).run();
 for(const id of ['TEST_A','TEST_B'])await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind(id,id.toLowerCase(),'TEST Buyer '+id,'000','Jaipur, Rajasthan',salt,hash,'active',Date.now()).run();
 const api=async(uri:string,body?:unknown,cookie='')=>{const r=await mf.dispatchFetch(base+uri,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const distributor=(await api('/api/distributor-auth',{action:'login',username:'test_a',password})).cookie;assert.ok(admin&&distributor);
 // Let established automatic master imports finish before testing read-only revision invariance.
 await api('/api/state',undefined,admin);
 const baseline=await db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>();
 const q={distributorId:'TEST_A',lines:[{code:product.code,color:'Blue',pcs:10}]};
 await check('anonymous settings denied403',async()=>assert.equal((await api('/api/discount-management')).status,403));
 await check('distributor settings denied403',async()=>assert.equal((await api('/api/discount-management',undefined,distributor)).status,403));
 await check('stale revision rejected409 without writes',async()=>{const r=await api('/api/discount-management',{action:'saveRule',revision:69,rule:{}},admin);assert.equal(r.status,409);assert.match(r.data.error,/changed/)});
 await check('activation blocked absent approval',async()=>{const r=await api('/api/discount-management',{action:'activation',revision:baseline.revision,enabled:true,activationAt:new Date().toISOString()},admin);assert.equal(r.status,400);assert.match(r.data.error,/verified production backup/)});
 await check('another existing distributor quote denied',async()=>{const r=await api('/api/discount-management/quote',{...q,distributorId:'TEST_B'},distributor);assert.equal(r.status,400);assert.match(r.data.error,/own prices/)});
 await check('anonymous quote denied403',async()=>assert.equal((await api('/api/discount-management/quote',q)).status,403));
 await check('zero quantity rejected400',async()=>assert.equal((await api('/api/discount-management/quote',{...q,lines:[{code:product.code,color:'Blue',pcs:0}]},admin)).status,400));
 await check('fractional BDL rejected400',async()=>assert.equal((await api('/api/discount-management/quote',{...q,lines:[{code:product.code,color:'Blue',pcs:1}]},admin)).status,400));
 await check('invalid color rejected400',async()=>assert.equal((await api('/api/discount-management/quote',{...q,lines:[{code:product.code,color:'Missing',pcs:10}]},admin)).status,400));
 await check('impossible simulation date rejected400',async()=>{const r=await api('/api/discount-management/quote',{...q,date:'2100-02-31'},admin);assert.equal(r.status,400,JSON.stringify(r.data))});
 await check('disabled engine does not quote unactivated DD to distributor',async()=>{const r=await api('/api/discount-management/quote',q,distributor);assert.equal(r.status,200);assert.equal(r.data.active,false);assert.equal(r.data.lines[0].discountV2.dd,0,JSON.stringify(r.data))});
 await check('future dispatch simulator uses selected date for FD',async()=>{const r=await api('/api/discount-management/quote',{...q,date:'2100-01-02',mode:'dispatch',deliveryState:'Rajasthan'},admin);assert.equal(r.status,200);assert.equal(r.data.freight.percent,7,JSON.stringify(r.data.freight))});
 await check('all read-only and rejected calls preserve revision/payload',async()=>{const saved=await db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>();assert.deepEqual(saved,baseline)});
 fs.writeFileSync('test_reports/discount_api_edges_iter43.json',JSON.stringify(results,null,2));
 // Leave only an inactive zero rule for UI edit coverage. This is disposable fixture setup, not a staging mutation.
 const uiState=JSON.parse(baseline.payload);uiState.discountV2.rules=uiState.discountV2.rules.filter((r:any)=>r.type==='DD').map((r:any)=>({...r,percent:0,status:'inactive'}));await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(uiState)).run();
 if(process.env.DISCOUNT_EXTENDED_REVIEW==='1'){
  uiState.products.push({...product,id:'TEST_OTHER',code:'TEST_OTHER',name:'TEST Other',category:'OTHER'});
  uiState.discountV2.rules=[];
  for(const raw of [{type:'DD',percent:15},{type:'SID',code:product.code,percent:3},{type:'FD',state:'Rajasthan',percent:7}])uiState.discountV2.rules.push(validateRule({name:'TEST '+raw.type,start:'2020-01-01',noExpiry:true,status:'active',...raw} as any,uiState,['TEST_A','TEST_B'],'TEST Admin'));
  const make=(id:string,ref:string,code:string,color:string,pcs:number,party:string,who:string)=>({...quoteV2(uiState,[{code,color,pcs,pack:10,rate:118}],who,'2026-12-01')[0],id,ref,date:'2026-12-01',party,city:'Jaipur, Rajasthan',submitter:'distributor:'+who,remaining:pcs,packedAt:10,pricingVersion:'PRIMARY_DISCOUNTS_V2'});
  uiState.orders=[make('TEST_O1','TEST_SO_ALPHA',product.code,'Blue',10,'TEST Buyer TEST_A','TEST_A'),make('TEST_O2','TEST_SO_ALPHA','TEST_OTHER','Red',10,'TEST Buyer TEST_A','TEST_A'),make('TEST_O3','TEST_SO_BETA',product.code,'Red',20,'TEST Buyer TEST_B','TEST_B')];
  uiState.dispatch=[];uiState.dispatchPlans=[];
  const shipped=(id:string,rows:{order:any;pcs:number}[],date:string)=>{const f=freightQuote(uiState,rows,'TEST_A','Rajasthan','Jaipur, Rajasthan',undefined,'TEST','all',date);uiState.dispatchPlans.push({id,ref:id,orderRef:'TEST_SO_ALPHA',party:'TEST Buyer TEST_A',status:'Dispatched',dispatchedAt:date+'T12:00:00Z',freightV2:f});for(const r of rows)uiState.dispatch.unshift({id:id+r.order.id,orderLineId:r.order.id,pcs:r.pcs,date,dispatchPlanId:id});};
  shipped('TEST_DN1',[{order:uiState.orders[0],pcs:5},{order:uiState.orders[1],pcs:10}],'2026-12-02');
  shipped('TEST_DN2',[{order:uiState.orders[0],pcs:5}],'2026-12-03');
  await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(uiState)).run();
  const revision=()=>db.prepare('SELECT revision FROM operations_state WHERE id=1').first<any>();
  const f={...uiState.discountV2.freight,start:'2026-12-02',end:'2026-12-03',noExpiry:false};
  await check('FD eligibility invalid range rejected',async()=>{const r=await api('/api/discount-management',{action:'saveFreight',revision:(await revision()).revision,freight:{...f,end:'2026-12-01'}},admin);assert.equal(r.status,400);assert.match(r.data.error,/end date/)});
  await check('FD eligibility validity saves and reads in disposable D1',async()=>{const r=await api('/api/discount-management',{action:'saveFreight',revision:(await revision()).revision,freight:f},admin);assert.equal(r.status,200);assert.deepEqual((await api('/api/discount-management',undefined,admin)).data.settings.freight,f)});
  for(const [date,percent] of [['2026-12-01',0],['2026-12-02',7],['2026-12-03',7],['2026-12-04',0]] as const)await check('simulator FD eligibility date '+date,async()=>{const r=await api('/api/discount-management/quote',{...q,date,mode:'dispatch',deliveryState:'Rajasthan'},admin);assert.equal(r.status,200);assert.equal(r.data.freight.percent,percent,JSON.stringify(r.data.freight))});
  await check('simulator explicit FD opt out and registered state fallback',async()=>{const r=await api('/api/discount-management/quote',{...q,date:'2026-12-02',mode:'dispatch',applyFreight:false},admin);assert.equal(r.status,200);assert.equal(r.data.freight.percent,0);assert.equal(r.data.freight.deliveryState,'Rajasthan');assert.equal(r.data.freight.stateSource,'registered');assert.equal(r.data.freight.byOrderLine['0'].remainingPcs,0)});
  fs.writeFileSync('test_reports/discount_extended_api_iter44.json',JSON.stringify(results,null,2));
 }
 if(process.env.DISCOUNT_REVIEW_ITER45==='1'){
  const row=await db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>(),working=JSON.parse(row.payload);
  const write=()=>db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(working)).run();
  working.dispatchPlans[0].actualDate='2026-12-03';working.dispatchPlans[0].dispatchedAt='2027-01-15T12:00:00Z';await write();
  await check('report API uses actual transaction date while retaining confirmation timestamp',async()=>{const r=await api('/api/discount-management',undefined,admin),d=r.data.dispatch.find((x:any)=>x.id===working.dispatchPlans[0].id);assert.equal(d.date,'2026-12-03');assert.equal(d.confirmedAt,'2027-01-15T12:00:00Z')});
  working.discountV2.freight.automatic=false;await write();
  for(const [choice,expected] of [[true,7],[false,0],[undefined,0]] as const)await check('manual FD simulator explicit choice '+choice,async()=>{const r=await api('/api/discount-management/quote',{...q,date:'2026-12-02',mode:'dispatch',deliveryState:'Rajasthan',...(choice===undefined?{}:{applyFreight:choice})},admin);assert.equal(r.status,200);assert.equal(r.data.freight.percent,expected)});
  working.discountV2.enabled=true;working.discountV2.activationAt='2020-01-01T00:00:00Z';
  const add=(raw:any)=>working.discountV2.rules.push(validateRule({name:'TEST own',start:'2020-01-01',noExpiry:true,status:'active',...raw},working,['TEST_A','TEST_B'],'TEST Admin'));
  add({type:'DD',percent:20,distributorId:'TEST_A',name:'TEST_OWN_SCHEME',noExpiry:false,end:'2099-12-31'});
  add({type:'DD',percent:80,distributorId:'TEST_B',name:'TEST_COMPETITOR_SECRET'});
  add({type:'SKU',percent:10,code:product.code,color:'Blue'});await write();
  await check('active catalogue own per-colour prices and scheme/date privacy',async()=>{const r=await api('/api/discount-management/catalogue',undefined,distributor);assert.equal(r.status,200);const blue=r.data.offers.find((x:any)=>x.code===product.code&&x.color==='Blue'),red=r.data.offers.find((x:any)=>x.code===product.code&&x.color==='Red');assert.equal(blue.dd,20);assert.equal(blue.sku,10);assert.equal(blue.netBasicPaise,6984);assert.equal(red.netBasicPaise,7760);assert.equal(red.sku,0);assert.equal(blue.validUntil,'2099-12-31');assert.ok(blue.schemeNames.includes('TEST_OWN_SCHEME'));assert.ok(!JSON.stringify(r.data).includes('TEST_COMPETITOR_SECRET'));for(const offer of r.data.offers)for(const key of ['defaultDD','overrideDD','distributorId','rules','audit'])assert.equal(offer[key],undefined)});
  await check('active catalogue cross-distributor denied and admin selection allowed',async()=>{assert.equal((await api('/api/discount-management/catalogue?distributorId=TEST_B',undefined,distributor)).status,403);assert.equal((await api('/api/discount-management/catalogue?distributorId=TEST_B',undefined,admin)).data.offers.find((x:any)=>x.code===product.code).dd,80)});
  await check('all management mutation actions reject distributor before parsing',async()=>{for(const action of ['saveRule','duplicateRule','setStatus','bulkStatus','saveFreight','activation','validateImport','importRules'])assert.equal((await api('/api/discount-management',{action,revision:row.revision},distributor)).status,403);assert.equal((await api('/api/discount-management/freight?planId=TEST',undefined,distributor)).status,403)});
  // An anomalous current-master type simulates stale historical metadata; saved refs must win.
  working.discountV2.rules.find((r:any)=>r.type==='DD'&&!r.distributorId).type='SKU';await write();
  fs.writeFileSync('test_reports/discount_independent_api_iter45.json',JSON.stringify(results,null,2));
 }
 const bundles=await build({entryPoints:[process.env.DISCOUNT_REVIEW_ITER45==='1'?'tests/discount-v2-independent-fixture-iter45.tsx':'tests/discount-v2-review-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`;
 server=createServer(async(req,res)=>{try{
  if(req.url?.startsWith('/api/')){
   const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks);
   const origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);
   const response=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});
   const out:Record<string,string|string[]>={};response.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=response.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
   res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));
  }else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){
   const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.writeHead(200);res.end(fs.readFileSync(file));
  }else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',[process.env.DISCOUNT_REVIEW_BROWSER_SCRIPT||'tests/e2e_discount_v2_readonly_iter43.py'],{stdio:'inherit',env:{...process.env,DISCOUNT_FIXTURE_URL:url.toString(),DISCOUNT_FIXTURE_COOKIE:admin}});child.on('exit',resolve)});
 assert.equal(code,0,'Independent isolated UI failures; see report');
 assert.equal(results.filter(r=>!r.passed).length,0,'Independent isolated API failures; see report');
}finally{server?.close();await mf.dispose()}