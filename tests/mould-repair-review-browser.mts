// Disposable real Worker/D1 fixture for a browser PDF and repair workflow. Never writes public data.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync} from "node:crypto";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {build} from "esbuild";
import {Miniflare} from "miniflare";
import {initial} from "../lib/operations";
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve("dist/server"),files=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString("hex"),password="TEST_"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const mf=new Miniflare({modules:files.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash,...(process.env.EMERGENT_STORAGE_KEY?{EMERGENT_STORAGE_KEY:process.env.EMERGENT_STORAGE_KEY}:{})}});
let server:ReturnType<typeof createServer>|undefined;
try{
 const db=await mf.getD1Database("DB");for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
 const auth=await mf.dispatchFetch(base+"/api/admin-auth",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({action:"login",username:"sphomes_admin",password})});assert.equal(auth.status,200);const cookie=auth.headers.get("set-cookie")?.split(";")[0]||"";assert.ok(cookie);
 const post=async(action:Record<string,unknown>)=>{const state=await mf.dispatchFetch(base+"/api/state",{headers:{Origin:base,Cookie:cookie}}).then(r=>r.json()) as {revision:number};const result=await mf.dispatchFetch(base+"/api/state",{method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({...action,revision:state.revision})});assert.equal(result.status,200,JSON.stringify(await result.json()).slice(0,200))};
 await post({type:"manufacturingMaster",kind:"moulds",record:{id:"TEST_REPAIR_MOULD",name:"C310 test mould"}});
 await post({type:"mouldRepairStart",mouldId:"TEST_REPAIR_MOULD",problem:"Worn ejector pin needs Tool Room repair",photoIds:[]});
 const bundles=await build({entryPoints:["tests/dispatch-planning-fixture.tsx"],bundle:true,write:false,outdir:"fixture",format:"iife",jsx:"automatic",minify:true});const js=bundles.outputFiles.find(f=>f.path.endsWith(".js"))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith(".css"))!.text;
 server=createServer(async(req,res)=>{try{if(req.url?.startsWith("/api/")){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),origin="http://"+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!["connection","content-length","transfer-encoding"].includes(k))headers.set(k,Array.isArray(v)?v.join(","):v);const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=="set-cookie")out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out["set-cookie"]=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));}else{res.writeHead(200,{"Content-Type":"text/html"});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}}catch(e){console.error("Fixture proxy:",e);res.writeHead(500);res.end("Fixture proxy failed")}});
 await new Promise<void>(resolve=>server!.listen(0,"127.0.0.1",resolve));const address=server.address();assert.ok(address&&typeof address==="object");const url=new URL(base);url.protocol="http:";url.hostname=address.address;url.port=String(address.port);url.pathname="/";
 const staffCookies:Record<string,string>={};
 for(const role of ["Production","Packing","Dispatch"]){const r=await mf.dispatchFetch(base+"/api/staff-admin",{method:"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({action:"save",username:"TEST_review_"+role,role,password})});assert.equal(r.status,200);const login=await mf.dispatchFetch(base+"/api/staff-auth",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({action:"login",username:"TEST_review_"+role,password})});assert.equal(login.status,200);staffCookies[role]=login.headers.get("set-cookie")!.split(";")[0];}
 const code=await new Promise<number|null>(resolve=>{const child=spawn("/usr/local/bin/python3",[process.env.REPAIR_BROWSER_SCRIPT||"tests/e2e_mould_repairs_review.py"],{stdio:"inherit",env:{...process.env,REPAIR_FIXTURE_URL:url.toString(),REPAIR_ADMIN_COOKIE:cookie,REPAIR_STAFF_COOKIES:JSON.stringify(staffCookies)}});child.on("exit",resolve)});
 const photos=await db.prepare("SELECT id,storage_path,size,content_type FROM mould_repair_photos").all().catch(()=>({results:[]}));
 const artifact="test_reports/mould_browser_storage_iter32.json",previous=fs.existsSync(artifact)?JSON.parse(fs.readFileSync(artifact,"utf8")):[];fs.writeFileSync(artifact,JSON.stringify([...previous,...photos.results],null,2));assert.equal(code,0);
}finally{server?.close();await mf.dispose()}