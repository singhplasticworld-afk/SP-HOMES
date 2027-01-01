// Actual built Worker and disposable D1 only; no network business API requests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {Miniflare} from 'miniflare';
const source=JSON.parse(fs.readFileSync(process.env.DISCOUNT_GATE_SOURCE!,'utf8'));
const base=process.env.preview_endpoint;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(16).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
// Approval values exist ONLY in this ephemeral test Worker, never in Vite or staging.
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash,SP_DISCOUNT_ACTIVATION_APPROVED:'true',SP_DISCOUNT_TALLY_COMPATIBLE:'true'}});
const results:any[]=[];
async function check(name:string,fn:()=>any){try{await fn();results.push({name,passed:true});console.log('PASS '+name)}catch(e){results.push({name,passed:false,details:String(e)});console.log('FAIL '+name+' '+e)}}
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const initial=structuredClone(source.state);initial.discountV2.rules=[];
 await db.prepare('INSERT INTO operations_state VALUES(1,?,?)').bind(source.revision,JSON.stringify(initial)).run();
 const a=source.account,id=a.id;
 await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind(id,a.username,a.firm,a.contact,a.city,salt,hash,'active',a.created_at).run();
 for(const [table,rows] of [['tally_debtor_master',source.tally_master],['tally_debtor_links',source.tally_links]] as const)for(const row of rows){const keys=Object.keys(row);await db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).bind(...keys.map(k=>row[k])).run()}
 const api=async(uri:string,body?:any,cookie='',method=body===undefined?'GET':'POST')=>{const r=await mf.dispatchFetch(base+uri,{method,headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json() as any,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await api('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie,dist=(await api('/api/distributor-auth',{action:'login',username:a.username,password})).cookie;assert.ok(admin&&dist);
 const snap=()=>db.prepare('SELECT revision,payload FROM operations_state WHERE id=1').first<any>();
 const saved=async()=>JSON.parse((await snap()).payload);
 const put=(s:any)=>db.prepare('UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1').bind(JSON.stringify(s)).run();
 const line={code:'C310',color:'Blue',qty:1,pack:288,dealerRate:29};
 const cart=()=>api('/api/primary-sales/cart',{distributorId:id,lines:[line]},admin);
 const make=async(cookie:string)=>{const q=await cart();assert.equal(q.status,200);const body={distributorId:id,requestId:randomUUID(),pricingVersion:q.data.version,...(cookie===admin?{expectedQuote:q.data.signature}:{}),lines:[line],draft:true,remarks:'TEST_activation_draft_iter55'};const r=await api('/api/distributor-order',body,cookie);assert.equal(r.status,200,JSON.stringify(r));return {body,...r.data}};
 const submit=async(draft:any,cookie:string)=>api('/api/primary-sales',{action:'submitOrder',key:draft.key,expectedVersion:draft.version,revision:(await snap()).revision},cookie);
 const historical=initial.orders.filter((o:any)=>o.ref==='SO6');assert.ok(historical.length);
 const pdfText=async()=>{const r=await mf.dispatchFetch(base+'/api/commercial-pdf?kind=order&ref=SO6',{headers:{Cookie:admin}});assert.equal(r.status,200);return execFileSync('pdftotext',['-layout','-','-'],{input:Buffer.from(await r.arrayBuffer()),encoding:'utf8'})};
 const oldText=await pdfText();let oldDist:any,oldAdmin:any,submitted:any,submittedRows:any,submittedManaged:any,submittedText:string;
 const orderPdfText=async(ref:string)=>{const r=await mf.dispatchFetch(base+'/api/commercial-pdf?kind=order&ref='+encodeURIComponent(ref),{headers:{Cookie:admin}});assert.equal(r.status,200);return execFileSync('pdftotext',['-layout','-','-'],{input:Buffer.from(await r.arrayBuffer()),encoding:'utf8'})};
 await check('00 generated historical submitted V1 SO recorded before activation',async()=>{submitted=await make(dist);assert.equal((await submit(submitted,dist)).status,200);const s=await saved();submittedRows=s.orders.filter((o:any)=>o.requestId===submitted.requestId);submittedManaged=s.primaryWorkflow.orders[submitted.key];assert.equal(submittedManaged.status,'Submitted');assert.ok(submittedRows.every((o:any)=>o.pricingVersion==='PRIMARY_UNDISCOUNTED_V1'));submittedText=await orderPdfText(submitted.ref)});
 await check('01 preactivation zero-discount Distributor and Admin drafts persist V1',async()=>{oldDist=await make(dist);oldAdmin=await make(admin);const s=await saved();for(const draft of [oldDist,oldAdmin]){const rows=s.orders.filter((o:any)=>o.requestId===draft.requestId);assert.equal(rows.length,1);assert.equal(rows[0].pricingVersion,'PRIMARY_UNDISCOUNTED_V1');assert.equal(rows[0].grossPaise,835200);assert.equal(s.primaryWorkflow.orders[draft.key].status,'Draft')}assert.equal(s.primaryWorkflow.orders[oldDist.key].source,'Distributor');assert.equal(s.primaryWorkflow.orders[oldAdmin.key].source,'Admin')});
 await check('02 isolated activation endpoint validates archive, default DD and activationAt',async()=>{
  const baseline=await saved();
  for(const variant of ['archive','default','date']){
   const s=structuredClone(baseline);s.discountV2.rules=structuredClone(source.state.discountV2.rules);if(variant==='archive')delete s.discountArchive;if(variant==='default')s.discountV2.rules=[];await put(s);
   const before=await snap(),r=await api('/api/discount-management',{action:'activation',revision:before.revision,enabled:true,activationAt:variant==='date'?'TEST_invalid':'2000-01-01T00:00:00Z'},admin);assert.equal(r.status,400,JSON.stringify(r));assert.match(r.data.error,variant==='archive'?/Archive/:variant==='default'?/default DD/:/effective activation/);assert.deepEqual(await snap(),before);
  }
  const s=structuredClone(baseline);s.discountV2.rules=structuredClone(source.state.discountV2.rules);await put(s);
  const r=await api('/api/discount-management',{action:'activation',revision:(await snap()).revision,enabled:true,activationAt:'2000-01-01T00:00:00Z',reason:'TEST disposable activation only'},admin);assert.equal(r.status,200,JSON.stringify(r));assert.equal((await saved()).discountV2.enabled,true);
 });
 for(const [role,getDraft,cookie] of [['Distributor',()=>oldDist,dist],['Admin',()=>oldAdmin,admin]] as const)await check(`03 ${role} old V1 draft blocked after V2 activation without write`,async()=>{const before=await snap(),r=await submit(getDraft(),cookie);assert.equal(r.status,400,JSON.stringify(r));assert.match(r.data.error,/activation or pricing changed.*Reopen and reprice/);assert.deepEqual(await snap(),before);assert.equal((await saved()).primaryWorkflow.orders[getDraft().key].status,'Draft')});
 for(const [role,cookie] of [['Distributor',dist],['Admin',admin]] as const)await check(`04 new ${role} V2 draft submits once and retry never duplicates`,async()=>{const draft=await make(cookie);let s=await saved(),rows=s.orders.filter((o:any)=>o.requestId===draft.requestId);assert.equal(rows.length,1);assert.equal(rows[0].pricingVersion,'PRIMARY_DISCOUNTS_V2');assert.equal(rows[0].discountV2.dd,15);assert.equal((await submit(draft,cookie)).status,200);s=await saved();assert.equal(s.primaryWorkflow.orders[draft.key].status,'Submitted');assert.equal(s.orders.filter((o:any)=>o.requestId===draft.requestId).length,1);const before=await snap(),retry=await api('/api/distributor-order',draft.body,cookie);assert.equal(retry.status,200);assert.equal(retry.data.ref,draft.ref);assert.deepEqual(await snap(),before);const sub=await submit(draft,cookie);assert.equal(sub.status,400);assert.deepEqual(await snap(),before);const lookup=await api('/api/distributor-order?distributorId='+id+'&requestId='+draft.requestId,undefined,cookie);assert.equal(lookup.data.receipt.ref,draft.ref);assert.equal(lookup.data.receipt.status,'Submitted')});
 await check('05 historical SO6 rows/PDF, all prior orders, stock, products and Tally links unchanged',async()=>{const s=await saved();assert.deepEqual(s.orders.filter((o:any)=>o.ref==='SO6'),historical);assert.deepEqual(s.orders.filter((o:any)=>!String(o.remarks||'').startsWith('TEST_activation_draft_iter55')),initial.orders);assert.equal(await pdfText(),oldText);assert.deepEqual(s.stock,initial.stock);assert.deepEqual(s.products,initial.products);for(const [table,rows] of [['tally_debtor_master',source.tally_master],['tally_debtor_links',source.tally_links]] as const){const result=await db.prepare(`SELECT * FROM ${table}`).all();assert.deepEqual(result.results,rows)}});
 await check('06 historical submitted V1 SO keeps exact rows, status, saved prices and PDF text after activation',async()=>{const s=await saved();assert.deepEqual(s.orders.filter((o:any)=>o.requestId===submitted.requestId),submittedRows);assert.deepEqual(s.primaryWorkflow.orders[submitted.key],submittedManaged);assert.equal(await orderPdfText(submitted.ref),submittedText)});
 fs.writeFileSync('test_reports/activation_draft_iter55.json',JSON.stringify(results,null,2));assert.equal(results.filter(r=>!r.passed).length,0,'Findings retained');
}finally{await mf.dispose()}