// Actual worker routes with disposable D1 metadata; no storage transport is mocked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync,randomUUID} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
const root=path.resolve('dist/server'),base=process.env.preview_endpoint!;
assert.ok(base);
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const failures:string[]=[];
const check=(name:string,fn:()=>void)=>{try{fn();console.log('PASS '+name)}catch(e){failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D','test_dist','TEST Distributor','9876543210','TEST City',salt,hash,'active',Date.now()).run();
 await db.prepare('INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)').bind('Production','test_staff',salt,hash,'active',Date.now()).run();
 await db.prepare('INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind('TEST_COMPANY','test_company','TEST Company','9876543210','TEST Territory',salt,hash,'active','["TEST_D"]','{}',Date.now()).run();
 await db.prepare('INSERT INTO sfa_salesmen VALUES(?,?,?,?,?,?,?,?,?,?)').bind('TEST_SFA','TEST_D','test_sfa','TEST SFA','9876543210','TEST Territory',salt,hash,'active',Date.now()).run();
 const call=async(p:string,body?:any,cookie='',headers:Record<string,string>={})=>{
  let payload:any=body===undefined?undefined:JSON.stringify(body),contentType=body===undefined?undefined:'application/json';
  if(body instanceof FormData){const encoded=new Request(base,{method:'POST',body});contentType=encoded.headers.get('content-type')!;payload=await encoded.arrayBuffer();}
  return mf.dispatchFetch(base+p,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(contentType?{'Content-Type':contentType}:{}),...headers},...(payload!==undefined?{method:'POST',body:payload}:{})});
 };
 const login=async(p:string,username:string)=>(await call(p,{action:'login',username,password})).headers.get('set-cookie')!.split(';')[0];
 const admin=await login('/api/admin-auth','sphomes_admin'),dist=await login('/api/distributor-auth','test_dist'),staff=await login('/api/staff-auth','test_staff');
 const company=await login('/api/company-sales-auth','test_company'),sfa=await login('/api/sfa-auth','test_sfa');
 const state=async()=>await (await call('/api/state',undefined,admin)).json() as any;
 const form=(parts:{name:string,type:string,bytes:Uint8Array}[]=[])=>{const f=new FormData();for(const p of parts)f.append('file',new Blob([new Uint8Array(p.bytes).buffer],{type:p.type}),p.name);return f};
 for(const cookie of ['',staff,dist,company,sfa]){const r=await call('/api/product-photos',form(),cookie);check('non-admin upload denied',()=>assert.equal(r.status,403));}
 const cross=await call('/api/product-photos',form(),admin,{Origin:new URL(base).origin.replace('https://','https://foreign.')});check('cross-origin upload denied',()=>assert.equal(cross.status,403));
 const bad=[{name:'missing',parts:[],status:400},{name:'empty',parts:[{name:'TEST_empty.jpg',type:'image/jpeg',bytes:new Uint8Array()}],status:413},{name:'SVG',parts:[{name:'TEST.svg',type:'image/svg+xml',bytes:new TextEncoder().encode('<svg></svg>')}],status:415},{name:'invalid magic',parts:[{name:'TEST.jpg',type:'image/jpeg',bytes:new TextEncoder().encode('not an image')}],status:415},{name:'multiple',parts:[{name:'TEST.jpg',type:'image/jpeg',bytes:new Uint8Array([1])},{name:'TEST2.jpg',type:'image/jpeg',bytes:new Uint8Array([1])}],status:400},{name:'oversize bytes',parts:[{name:'TEST.jpg',type:'image/jpeg',bytes:new Uint8Array(5*1024*1024+70000)}],status:413}];
 for(const t of bad){const r=await call('/api/product-photos',form(t.parts),admin),d=await r.json() as any;check('validation '+t.name,()=>{assert.equal(r.status,t.status);assert.equal(typeof d.error,'string')});}
 const corrupt=new Uint8Array(24);corrupt.set([255,216,255,224]);corrupt.set([255,217],22);
 for(const [name,type,bytes] of [
  ['JPEG-shaped corrupt','image/jpeg',corrupt],
  ['truncated PNG','image/png',new Uint8Array(fs.readFileSync('tests/fixtures/product-photos/TEST_real.png')).slice(0,-8)],
  ['truncated WebP','image/webp',new Uint8Array(fs.readFileSync('tests/fixtures/product-photos/TEST_real.webp')).slice(0,-8)],
 ] as const){const result=await call('/api/product-photos',form([{name:'TEST_bad',type,bytes}]),admin);const data=await result.json() as any;check(name+' HTTP415',()=>{assert.equal(result.status,415);assert.match(data.error,/valid JPG/)});}
 // Ensure table using an authorized invalid-ID query, then insert explicitly isolated metadata fixtures.
 const id=randomUUID(),replacement=randomUUID(),deleted=randomUUID(),foreign=randomUUID();
 await call('/api/product-photos/'+id,undefined,admin);
 for(const [photo,owner,gone] of [[id,'sp-homes-factory',0],[replacement,'sp-homes-factory',0],[deleted,'sp-homes-factory',1],[foreign,'TEST_foreign',0]] as const)await db.prepare('INSERT INTO product_photos VALUES(?,?,?,?,?,?,?,?)').bind(photo,owner,'TEST_fixture_not_uploaded/'+photo+'.jpg','TEST_fixture.jpg','image/jpeg',24,new Date().toISOString(),gone).run();
 let current=await state();
 const product={type:'product',code:'TEST_PHOTO',name:'TEST Photo',category:'TEST',pack:1,dealerRate:118,colors:[current.state.colors[0]],colorApplicabilityConfirmed:true};
 for(const photoId of ['../../TEST','bad',randomUUID(),deleted,foreign,12]){const r=await call('/api/state',{...product,photoId,revision:current.revision},admin);check('invalid/deleted/foreign photo rejected '+String(photoId).slice(0,8),()=>assert.equal(r.status,400));}
 let r=await call('/api/state',{...product,photoId:id,revision:current.revision},admin);check('valid D1 metadata accepts product creation',()=>assert.equal(r.status,200));
 current=await state();let saved=current.state.products.find((p:any)=>p.code===product.code);
 check('photoId persists create then GET',()=>assert.equal(saved.photoId,id));
 const catalogue=await (await call('/api/distributor-order',undefined,dist)).json() as any;
 check('distributor catalogue prefers uploaded photo',()=>assert.equal(catalogue.products.find((p:any)=>p.code===product.code).photo,'/api/product-photos/'+id));
 const cataloguePhoto=async(route:string,cookie:string,headers:Record<string,string>)=>{const result=await call(route,undefined,cookie,headers);assert.equal(result.status,200);const data=await result.json() as any;return data.products.find((p:any)=>p.code===product.code)?.photo;};
 for(const [label,route,cookie,headers] of [['company','/api/company-sales',company,{'x-sp-company-sales':'employee'}],['SFA','/api/sfa',sfa,{'x-sp-sfa':'salesman'}]] as const){const photo=await cataloguePhoto(route,cookie,headers);check(label+' catalogue uploaded photo',()=>assert.equal(photo,'/api/product-photos/'+id));}
 for(const cookie of [dist,staff,company,sfa]){const result=await call('/api/product-photos/'+id,undefined,cookie,{'If-None-Match':'"'+id+'"'});check('attached photo conditional authorized to catalogue',()=>{assert.equal(result.status,304);assert.match(result.headers.get('cache-control')||'',/private/);assert.match(result.headers.get('vary')||'',/Cookie/)});}
 r=await call('/api/state',{...product,editing:true,photoId:id,revision:current.revision-1},admin);check('stale revision CAS',()=>assert.equal(r.status,409));
 r=await call('/api/state',{...product,editing:true,photoId:id,revision:current.revision},admin);check('photo edit accepted',()=>assert.equal(r.status,200));current=await state();
 check('photoId persists edit then GET',()=>assert.equal(current.state.products.find((p:any)=>p.code===product.code).photoId,id));
 r=await call('/api/state',{...product,editing:true,revision:current.revision},admin);current=await state();check('omission retains photo',()=>assert.equal(current.state.products.find((p:any)=>p.code===product.code).photoId,id));
 r=await call('/api/state',{...product,editing:true,photoId:replacement,revision:current.revision},admin);current=await state();check('replacement ID persists edit then GET',()=>{assert.equal(r.status,200);assert.equal(current.state.products.find((p:any)=>p.code===product.code).photoId,replacement)});
 for(const [label,route,cookie,headers] of [['distributor','/api/distributor-order',dist,{}],['company','/api/company-sales',company,{'x-sp-company-sales':'employee'}],['SFA','/api/sfa',sfa,{'x-sp-sfa':'salesman'}]] as const){const photo=await cataloguePhoto(route,cookie,headers);check(label+' catalogue replacement visible',()=>assert.equal(photo,'/api/product-photos/'+replacement));}
 r=await call('/api/state',{...product,editing:true,photoId:null,revision:current.revision},admin);current=await state();check('null removal persists',()=>assert.equal(current.state.products.find((p:any)=>p.code===product.code).photoId,null));
 for(const [label,route,cookie,headers] of [['distributor','/api/distributor-order',dist,{}],['company','/api/company-sales',company,{'x-sp-company-sales':'employee'}],['SFA','/api/sfa',sfa,{'x-sp-sfa':'salesman'}]] as const){const photo=await cataloguePhoto(route,cookie,headers);check(label+' catalogue removal visible',()=>assert.equal(photo,undefined));}
 for(const cookie of [dist,staff,company,sfa]){r=await call('/api/product-photos/'+id,undefined,cookie,{'If-None-Match':'"'+id+'"'});check('pending photo denied to catalogue',()=>assert.equal(r.status,404));}
 r=await call('/api/product-photos/'+id,undefined,admin,{'If-None-Match':'"'+id+'"'});check('own pending photo admin conditional read',()=>{assert.equal(r.status,304);assert.match(r.headers.get('cache-control')||'',/private/);assert.match(r.headers.get('vary')||'',/Cookie/)});
 r=await call('/api/product-photos/'+id,undefined,'',{'If-None-Match':'"'+id+'"'});check('conditional request authorizes before 304',()=>assert.equal(r.status,403));
 r=await call('/api/state',{...product,code:'TEST_PHOTO_NULL',photoId:null,revision:current.revision},admin);current=await state();check('explicit null on create persists',()=>{assert.equal(r.status,200);assert.equal(current.state.products.find((p:any)=>p.code==='TEST_PHOTO_NULL').photoId,null)});
 const legacy=current.state.products.find((p:any)=>p.code==='ST01');
 r=await call('/api/state',{...legacy,type:'product',editing:true,photoId:null,revision:current.revision},admin);current=await state();const removed=current.state.products.find((p:any)=>p.code==='ST01');
 check('isolated static-fallback removal persists',()=>{assert.equal(r.status,200);assert.equal(removed.photoId,null)});
 const legacyCatalogue=await (await call('/api/distributor-order',undefined,dist)).json() as any;
 check('isolated static-fallback removal visible',()=>assert.equal(legacyCatalogue.products.find((p:any)=>p.code==='ST01').photo,undefined));
 // No storage credentials bound: valid image reaches real adapter and returns clear unavailable message.
 const jpeg=new Uint8Array(fs.readFileSync('public/products/ST01.jpeg'));
 r=await call('/api/product-photos',form([{name:'TEST_unavailable.jpg',type:'image/jpeg',bytes:jpeg}]),admin);const unavailable=await r.json() as any;check('unavailable storage handled without mock',()=>{assert.equal(r.status,503);assert.match(unavailable.error,/not ready/)});
 if(failures.length)throw Error(failures.length+' checks failed:\n'+failures.join('\n'));
}finally{await mf.dispose()}