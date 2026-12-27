import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync,randomUUID} from "node:crypto";
import {Miniflare} from "miniflare";
import {bizomTeam,includeTeamGroups} from "../lib/bizom-team";
import {zeroPolicy} from "../lib/company-sales";
const manifest:Record<string,{id:string;salt:string;hash:string}>=Object.create(null);
const passwords:Record<string,string>={};
const team=bizomTeam(includeTeamGroups([]));
for(const p of team){const id=p.username.toLowerCase(),pw=randomBytes(16).toString("hex"),salt=randomBytes(32).toString("hex");passwords[id]=pw;manifest[id]={id:randomUUID(),salt,hash:pbkdf2Sync(pw,salt,100000,32,"sha256").toString("hex")}}
const root=path.resolve("dist/server"),moduleFiles=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:moduleFiles.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{BIZOM_TEAM_PROVISION:JSON.stringify(manifest)}});
try{
 const db=await mf.getD1Database("DB");
 for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind("trial","test_killer","Existing trial","","","salt","hash","active","[]",JSON.stringify(zeroPolicy),1).run();
 const outlet={outletId:"sample",distributorId:"7",distributor:"KUBER STORE",distributorCode:"SPD-06",name:"Example Outlet",status:"Active",approved:"Yes",beat:"B",beatId:"B"};
 await db.prepare("INSERT INTO bizom_history VALUES(?,?,?,?,?,?,?,?,?)").bind("outlet:sample","outlet","2026-12-26","sample","","",0,"QA",JSON.stringify(outlet)).run();
 await db.prepare("INSERT INTO bizom_mapping VALUES('employee','7','trial',1)").run();
 const before=await db.prepare("SELECT * FROM company_salesmen WHERE id='trial'").first();
 const base="http://localhost",url=base+"/api/company-sales-auth";
 assert.equal((await mf.dispatchFetch(url)).status,200);
 for(const p of team){
  const id=p.username.toLowerCase();
  const r=await mf.dispatchFetch(url,{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({action:"login",username:p.username,password:passwords[id]})});
  assert.equal(r.status,200);
  const a=await db.prepare("SELECT source_id FROM bizom_mapping WHERE kind='employee' AND target_id=?").bind(manifest[id].id).all<{source_id:string}>();
  assert.equal(a.results.length,p.firms.length);
  assert.ok(a.results.every(x=>x.source_id==="7"||p.firms.some(f=>x.source_id===f.groupId)));
 }
 assert.deepEqual(await db.prepare("SELECT * FROM company_salesmen WHERE id='trial'").first(),before);
 const count=await db.prepare("SELECT COUNT(*) AS n FROM bizom_mapping").first();
 assert.equal(count?.n,55);
 assert.equal((await mf.dispatchFetch(url)).status,200);
 assert.deepEqual(await db.prepare("SELECT COUNT(*) AS n FROM bizom_mapping").first(),count);
 console.log("Verified all five real HTTP logins, 54 Bizom assignments, trial preservation and idempotent provisioning.");
}finally{await mf.dispose()}
