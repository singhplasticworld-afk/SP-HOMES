// All accounts, sessions and writes in this test live only in a disposable Miniflare D1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pbkdf2Sync,randomBytes} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';

const base='https://mobile.test.invalid',root=path.resolve('dist/server');
const files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TestMobile_'+randomBytes(12).toString('hex'),digest=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+digest}});
const call=(route:string,options:Parameters<typeof mf.dispatchFetch>[1]={})=>mf.dispatchFetch(base+'/api/'+route,options);
const json=(body:unknown)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const authorized=(realm:string,token:string)=>({Authorization:'Bearer '+token,'X-SP-Mobile-Realm':realm});
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const state=initial();state.attendanceEmployees=[{id:'TEST001',name:'Test Operator',team:'Production',active:true}];
 await db.prepare('INSERT INTO operations_state VALUES(1,1,?)').bind(JSON.stringify(state)).run();
 for(const role of ['Production','Packing','Dispatch'])await db.prepare('INSERT INTO staff_accounts VALUES(?,?,?,?,?,?)').bind(role,'test_'+role.toLowerCase(),salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D1','test_distributor','Test Distributor','0000000000','Test City',salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO sfa_salesmen VALUES(?,?,?,?,?,?,?,?,?,?)').bind('TEST_S1','TEST_D1','test_field','Field Seller','0000000000','Test Region',salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind('TEST_C1','test_company','Company Seller','0000000000','Test Region',salt,digest,'active','[]',JSON.stringify({salary:0,perKm:0,localDaily:0,outDaily:0,localFood:0,outFood:0,target:0,incentive:0,maxDiscount:0,basis:'booked'}),Date.now()).run();
 const users=[['admin','sphomes_admin'],['staff','test_production'],['staff','test_packing'],['staff','test_dispatch'],['distributor','test_distributor'],['salesman','test_field'],['company-sales','test_company']] as const;
 const sessions:{realm:string;username:string;token:string}[]=[];
 for(const [realm,username] of users){
  const result=await call('mobile/auth',json({action:'login',realm,username,password}));
  const text=await result.text();
  assert.equal(result.status,200,`${realm}/${username} login failed: ${text}`);
  assert.equal(result.headers.get('set-cookie'),null,'mobile must never set a browser cookie');
  const data=JSON.parse(text) as {realm:string;token:string;account:{username:string}};
  assert.match(data.token,/^[a-f0-9]{64}$/);assert.equal(data.account.username,username);
  sessions.push({realm,username,token:data.token});
  assert.equal((await call('mobile/auth',{headers:authorized(realm,data.token)})).status,200);
 }
 const [admin,production,packing,dispatch,distributor,salesman,company]=sessions;
 const read=(route:string,session:typeof admin)=>call('mobile/'+route,{headers:authorized(session.realm,session.token)});
 const write=(route:string,session:typeof admin,body:unknown)=>call('mobile/'+route,{...json(body),headers:{...json(body).headers,...authorized(session.realm,session.token)}});
 for(const session of [admin,production,packing,dispatch])assert.equal((await read('state',session)).status,200);
 for(const session of [distributor,salesman,company]){assert.equal((await read('state',session)).status,403);assert.equal((await read('sales',session)).status,200)}
 assert.equal((await read('sales',production)).status,403);
 assert.equal((await call('mobile/state',{headers:{...authorized('admin',production.token),'oai-authenticated-user-email':'owner@example.com'}})).status,401,'forged role or owner header must not elevate staff');
 assert.equal((await read('plc-records?kind=record',production)).status,200);
 assert.equal((await read('plc-records?kind=standard',production)).status,403);
 assert.equal((await read('plc-records?kind=record',packing)).status,403);
 assert.equal((await read('plc-records/00000000-0000-4000-8000-000000000000/photo/0',admin)).status,404);
 assert.equal((await read('plc-records/00000000-0000-4000-8000-000000000000/photo/0',packing)).status,403);
 assert.equal((await read('product-photos/00000000-0000-4000-8000-000000000000',admin)).status,404);
 assert.equal((await write('state',packing,{type:'attendanceSave',revision:1,date:'2026-12-01',recorder:'Test',lines:[]})).status,403);
 const current=await (await read('state',production)).json() as {revision:number;state:{attendanceRecords:unknown[]}};
 const attendance=await write('state',production,{type:'attendanceSave',revision:current.revision,date:'2026-12-01',recorder:'Test',lines:[{employeeId:'TEST001',shift:'Day',status:'Present',inTime:'09:00',outTime:'18:00'}]});
 assert.equal(attendance.status,200,`native attendance action rejected: ${await attendance.text()}`);
 assert.equal(((await (await read('state',production)).json()) as {state:{attendanceRecords:unknown[]}}).state.attendanceRecords.length,1);
 const afterAttendance=await (await read('state',admin)).json() as {revision:number};
 assert.equal((await write('state',production,{type:'attendanceEmployee',revision:afterAttendance.revision,id:'TEST002',name:'Not Allowed',team:'Production'})).status,403);
 assert.equal((await write('state',admin,{type:'attendanceEmployee',revision:afterAttendance.revision,id:'TEST002',name:'Second Operator',team:'Production'})).status,200);
 const beforeItem=await (await read('state',admin)).json() as {revision:number;state:{colors:string[]}};
 const newItem=await write('state',admin,{type:'product',revision:beforeItem.revision,editing:false,code:'TEST_MOBILE_ITEM',name:'Test Mobile Item',category:'TEST',pack:12,minBdl:3,dealerRate:'118',stdWeightG:'72',colors:[beforeItem.state.colors[0]],colorApplicabilityConfirmed:true});
 assert.equal(newItem.status,200,`mobile Item Master save rejected: ${await newItem.text()}`);
 const savedItem=await (await read('state',admin)).json() as {state:{products:{code:string;pack:number;dealerRate:number}[]}};
 assert.equal(savedItem.state.products.find(p=>p.code==='TEST_MOBILE_ITEM')?.dealerRate,118);
 const savedTeam=await (await read('state',admin)).json() as {state:{attendanceEmployees:{id:string;name:string}[];attendanceRecords:{employeeId:string;status:string}[]}};
 assert.equal(savedTeam.state.attendanceEmployees.find(e=>e.id==='TEST002')?.name,'Second Operator');
 assert.equal(savedTeam.state.attendanceRecords.find(e=>e.employeeId==='TEST001')?.status,'Present');
 // Explicit bearer auth must ignore implicit cookies, foreign Origin and owner/portal headers.
 for(const route of ['state','plc-records','sales']){
  const denied=await call('mobile/'+route,{headers:{Cookie:'sp_admin='+admin.token,Origin:base,'oai-authenticated-user-email':'owner@example.com'}});
  assert.equal(denied.status,401);assert.match((await denied.json() as {error:string}).error,/login/i);
 }
 for(const candidate of sessions)for(const realm of ['admin','staff','distributor','salesman','company-sales'])if(realm!==candidate.realm){
  const mismatch=await call('mobile/auth',{headers:authorized(realm,candidate.token)});
  assert.equal(mismatch.status,401,'cross-realm bearer must not authenticate');
 }
 const forged=await call('mobile/state',{headers:{...authorized(packing.realm,packing.token),Origin:'https://foreign.invalid','x-sp-portal':'admin','oai-authenticated-user-id':'owner'}});
 assert.equal(forged.status,200);
 const packingView=await forged.json() as {state:{attendanceEmployees:unknown[];attendanceRecords:unknown[];products:{dealerRate?:number}[]}};
 assert.equal(packingView.state.attendanceEmployees.length,0);assert.equal(packingView.state.attendanceRecords.length,0);
 assert.ok(packingView.state.products.every(p=>p.dealerRate===undefined));
 // Non-empty sales fixtures prove own-account filtering, not merely empty-200 responses.
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D2','test_other_distributor','TEST Other Distributor','0000000000','TEST City',salt,digest,'active',Date.now()).run();
 for(const [id,dist,seller] of [['TEST_VISIT_OWN','TEST_D1','TEST_S1'],['TEST_VISIT_OTHER_SELLER','TEST_D1','TEST_S2'],['TEST_VISIT_OTHER_DIST','TEST_D2','TEST_S2']]){
  const payload={id,distributorId:dist,salesmanId:seller,kind:'visit',date:'2026-12-01',at:Date.now(),shiftId:'TEST_SHIFT',retailerId:'TEST_SHOP',start:{lat:0,lon:0,accuracy:1}};
  await db.prepare('INSERT INTO sfa_records(id,distributor_id,kind,payload) VALUES(?,?,?,?)').bind(id,dist,'visit',JSON.stringify(payload)).run();
 }
 const sellerView=await (await read('sales?distributorId=all',salesman)).json() as {records:{id:string}[]};
 assert.deepEqual(sellerView.records.map(r=>r.id),['TEST_VISIT_OWN']);
 for(const [id,seller] of [['TEST_COMPANY_OWN','TEST_C1'],['TEST_COMPANY_OTHER','TEST_C2']]){
  const payload={id,distributorId:'TEST_D1',salesmanId:seller,kind:'visit',date:'2026-12-01',at:Date.now(),dutyId:'TEST_DUTY',retailerId:'TEST_SHOP',start:{lat:0,lon:0,accuracy:1}};
  await db.prepare('INSERT INTO company_sales_records(id,kind,salesman_id,distributor_id,date,payload) VALUES(?,?,?,?,?,?)').bind(id,'visit',seller,'TEST_D1','2026-12-01',JSON.stringify(payload)).run();
 }
 const companyView=await (await read('sales',company)).json() as {records:{id:string}[]};
 assert.deepEqual(companyView.records.map(r=>r.id),['TEST_COMPANY_OWN']);
 // Record malformed input statuses without hiding the endpoint's actual behavior.
 for(const payload of ['null','{']){
  const malformed=await call('mobile/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
  console.log('OBSERVED malformed mobile auth status '+malformed.status);
 }
 // A multipart upload through the mobile bridge must hit the existing file validator.
 const upload=async(bytes:Uint8Array,mime:string)=>{
  const form=new FormData();form.append('file',new Blob([new Uint8Array(bytes).buffer],{type:mime}),'TEST_mobile.jpg');
  const encoded=new Request(base,{method:'POST',body:form});
  return call('mobile/product-photos',{method:'POST',headers:{...authorized(admin.realm,admin.token),'Content-Type':encoded.headers.get('content-type')!},body:await encoded.arrayBuffer()});
 };
 assert.equal((await upload(new TextEncoder().encode('not a jpeg'),'image/jpeg')).status,415);
 const valid=fs.readFileSync('public/products/ST01.jpeg');
 const unavailable=await upload(new Uint8Array(valid),'image/jpeg');
 assert.equal(unavailable.status,503,'valid image reached existing storage adapter; no storage key in disposable fixture');
 const preflight=await call('mobile/state',{method:'OPTIONS',headers:{Origin:'http://localhost:8082','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'Authorization,Content-Type,X-SP-Mobile-Realm'}});
 assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'*');
 await db.prepare("UPDATE staff_accounts SET status='disabled' WHERE role='Packing'").run();
 assert.equal((await read('state',packing)).status,401);
 await db.prepare("UPDATE company_salesmen SET status='disabled' WHERE id='TEST_C1'").run();
 assert.equal((await read('sales',company)).status,401);
 await db.prepare("UPDATE staff_sessions SET expires_at=0 WHERE role='Dispatch'").run();
 assert.equal((await read('state',dispatch)).status,401);
 await db.prepare("UPDATE distributors SET status='disabled' WHERE id='TEST_D1'").run();
 assert.equal((await read('sales',distributor)).status,401);assert.equal((await read('sales',salesman)).status,401,'disabled distributor revokes field access');
 assert.equal((await write('auth',admin,{action:'logout'})).status,200);assert.equal((await read('state',admin)).status,401);
 // Old browser login remains unchanged and still uses an HttpOnly cookie.
 const web=await call('admin-auth',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'login',username:'sphomes_admin',password})});
 assert.equal(web.status,200);assert.match(web.headers.get('set-cookie')||'',/HttpOnly/);
 const browserCookie=web.headers.get('set-cookie')!.split(';')[0];
 const browserHeaders={Cookie:browserCookie,Origin:base};
 assert.equal((await (await call('admin-auth',{headers:browserHeaders})).json() as {authenticated:boolean}).authenticated,true);
 const browserState=await call('state',{headers:browserHeaders});
 assert.equal(browserState.status,200);
 assert.ok((await browserState.json() as {state:{products:{code:string}[]}}).state.products.some(p=>p.code==='TEST_MOBILE_ITEM'));
 assert.equal((await call('admin-auth',{...json({action:'logout'}),headers:{...json({}).headers,...browserHeaders}})).status,200);
 assert.equal((await (await call('admin-auth',{headers:browserHeaders})).json() as {authenticated:boolean}).authenticated,false);
 assert.equal((await call('state',{headers:browserHeaders})).status,403);
 console.log('PASS original browser cookie login, authenticated GET persistence and logout revocation.');
 console.log('PASS seven existing login identities, scoped data, attendance/team actions, multipart validation, revocation and browser compatibility in disposable D1.');
}finally{await mf.dispose()}