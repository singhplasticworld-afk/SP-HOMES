// Real Worker/D1 browser fixture: all accounts and business writes are disposable.
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {pbkdf2Sync,randomBytes} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
const root=path.resolve('dist/server');
const files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(16).toString('hex'),digest=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+digest}});
const server=createServer(async(req,res)=>{try{
 const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
 const headers=new Headers();for(const [key,value]of Object.entries(req.headers))if(value&&key!=='host')headers.set(key,Array.isArray(value)?value.join(','):value);
 const result=await mf.dispatchFetch('https://fixture.test.invalid'+req.url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method||'GET')?{body:Buffer.concat(chunks)}:{})});
 res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
}catch{res.writeHead(500);res.end('Fixture forwarding failed')}});
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const state=initial();state.attendanceEmployees=[{id:'TEST001',name:'TEST Operator',team:'Production',active:true}];
 state.attendanceRecords=[{employeeId:'TEST001',date:'2026-12-01',shift:'Day',status:'Present',inTime:'09:00',outTime:'18:00'}] as typeof state.attendanceRecords;
 await db.prepare('INSERT INTO operations_state VALUES(1,1,?)').bind(JSON.stringify(state)).run();
 for(const role of ['Production','Packing','Dispatch'])await db.prepare('INSERT INTO staff_accounts VALUES(?,?,?,?,?,?)').bind(role,'test_'+role.toLowerCase(),salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_D1','test_distributor','TEST Distributor','0000000000','TEST City',salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO sfa_salesmen VALUES(?,?,?,?,?,?,?,?,?,?)').bind('TEST_S1','TEST_D1','test_field','TEST Field','0000000000','TEST Region',salt,digest,'active',Date.now()).run();
 await db.prepare('INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind('TEST_C1','test_company','TEST Company','0000000000','TEST Region',salt,digest,'active','[]',JSON.stringify({salary:0,perKm:0,localDaily:0,outDaily:0,localFood:0,outFood:0,target:0,incentive:0,maxDiscount:0,basis:'booked'}),Date.now()).run();
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();if(!address||typeof address==='string')throw Error('Missing fixture address');
 const code=await new Promise<number|null>((resolve,reject)=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_mobile_followup_iter37.py'],{env:{...process.env,MOBILE_FIXTURE_API:`http://127.0.0.1:${address.port}`,MOBILE_FIXTURE_PASSWORD:password},stdio:'inherit'});child.on('error',reject);child.on('close',resolve)});
 if(code!==0)process.exitCode=1;
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await mf.dispose()}