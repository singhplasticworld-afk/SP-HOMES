import {env} from "cloudflare:workers";
import {isOwner,getState} from "./state-server";
import {getStaff} from "./staff-auth";
import {manufacturing} from "./manufacturing";
import {PHOTO_OWNER,PhotoError} from "./product-photo-storage";

export type PLCPage={path:string;contentType:string;size:number};
export type PLCRow={id:string;owner_id:string;code:string;product_name:string;mapping_id:string;machine:string;mould:string;created_at:string;created_by:string;pages_json:string;shared_until?:string|null};
const validId=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
export async function plcActor(req:Request){
 if(await isOwner(req))return {name:"Admin",role:"Admin"};
 const staff=await getStaff(req);
 if(staff?.role==="Production")return {name:staff.username,role:"Production"};
 throw new PhotoError(403,"Admin or Production login required for PLC photo records.");
}
export async function ensurePLCTables(){
 await env.DB!.prepare("CREATE TABLE IF NOT EXISTS plc_photo_records(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,code TEXT NOT NULL,product_name TEXT NOT NULL,mapping_id TEXT NOT NULL,machine TEXT NOT NULL,mould TEXT NOT NULL,created_at TEXT NOT NULL,created_by TEXT NOT NULL,pages_json TEXT NOT NULL)").run();
 await env.DB!.prepare("CREATE TABLE IF NOT EXISTS plc_photo_shares(token_hash TEXT PRIMARY KEY,record_id TEXT NOT NULL,expires_at TEXT NOT NULL)").run();
 try{await env.DB!.prepare("CREATE UNIQUE INDEX IF NOT EXISTS plc_photo_shares_record_unique ON plc_photo_shares(record_id)").run()}
 catch(error){
  // Earlier versions could issue several links at once. Keep only the newest
  // per record before applying the one-active-link guarantee to older data.
  if(!String(error).includes("UNIQUE constraint failed"))throw error;
  await env.DB!.batch([
   env.DB!.prepare("DELETE FROM plc_photo_shares WHERE rowid NOT IN (SELECT MAX(rowid) FROM plc_photo_shares GROUP BY record_id)"),
   env.DB!.prepare("CREATE UNIQUE INDEX IF NOT EXISTS plc_photo_shares_record_unique ON plc_photo_shares(record_id)")
  ]);
 }
}
export async function plcRecord(id:unknown){
 if(!validId(id))return null;
 await ensurePLCTables();
 return env.DB!.prepare("SELECT * FROM plc_photo_records WHERE id=? AND owner_id=? AND pages_json<>'[]'").bind(id,PHOTO_OWNER).first<PLCRow>();
}
export const plcPages=(row:PLCRow):PLCPage[]=>JSON.parse(row.pages_json) as PLCPage[];
export const publicPLCRecord=(row:PLCRow)=>({id:row.id,code:row.code,productName:row.product_name,mappingId:row.mapping_id,machine:row.machine,mould:row.mould,createdAt:row.created_at,createdBy:row.created_by,pageCount:plcPages(row).length,sharedUntil:row.shared_until||null});
export async function plcRecords(){
 await ensurePLCTables();
 const now=new Date().toISOString();
 const result=await env.DB!.prepare("SELECT r.*,(SELECT MAX(expires_at) FROM plc_photo_shares WHERE record_id=r.id AND expires_at>?) AS shared_until FROM plc_photo_records r WHERE r.owner_id=? AND r.pages_json<>'[]' ORDER BY r.created_at DESC LIMIT 100").bind(now,PHOTO_OWNER).all<PLCRow>();
 return result.results.map(publicPLCRecord);
}
export async function plcMetadata(code:string,mappingId:string,machineName:string){
 // Photo-only captures do not require any product or machine registration.
 if(!code&&!mappingId&&!machineName.trim())return {productName:"",machine:"",mould:""};
 const {state}=await getState();
 const product=state.products.find(p=>p.code===code);
 if(!product)throw new PhotoError(400,"Select a valid product before taking PLC photos.");
 const m=manufacturing(state);
 if(mappingId){
  const mapping=m.mappings.find(x=>x.id===mappingId&&x.sku===code&&x.approved);
  if(!mapping)throw new PhotoError(400,"Select an approved machine–mould mapping for this product.");
  const machine=m.machines.find(x=>x.id===mapping.machineId),mould=m.moulds.find(x=>x.id===mapping.mouldId);
  return {productName:String(product.name),machine:String(machine?.name||mapping.machineId),mould:String(mould?.name||mapping.mouldId)};
 }
 const machine=machineName.trim();
 if(!machine||machine.length>120)throw new PhotoError(400,"Select a mapping or name the PLC machine.");
 return {productName:String(product.name),machine,mould:""};
}
export async function savePLCRecord(row:PLCRow){
 await ensurePLCTables();
 await env.DB!.prepare("INSERT INTO plc_photo_records(id,owner_id,code,product_name,mapping_id,machine,mould,created_at,created_by,pages_json) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(row.id,row.owner_id,row.code,row.product_name,row.mapping_id,row.machine,row.mould,row.created_at,row.created_by,row.pages_json).run();
}
export async function updatePLCPages(id:string,pages:PLCPage[]){
 const result=await env.DB!.prepare("UPDATE plc_photo_records SET pages_json=? WHERE id=? AND owner_id=?").bind(JSON.stringify(pages),id,PHOTO_OWNER).run();
 if(!result.meta.changes)throw new PhotoError(502,"Could not save the PLC photo page. Please retry.");
}
export async function discardEmptyPLCRecord(id:string){
 await env.DB!.prepare("DELETE FROM plc_photo_records WHERE id=? AND owner_id=? AND pages_json='[]'").bind(id,PHOTO_OWNER).run();
}
const tokenHash=async(token:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(b=>b.toString(16).padStart(2,"0")).join("");
export async function createPLCShare(id:string){
 const row=await plcRecord(id);if(!row)throw new PhotoError(404,"PLC record not found.");
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const token=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
 const expiresAt=new Date(Date.now()+7*24*60*60*1000).toISOString();
 await env.DB!.prepare("INSERT INTO plc_photo_shares(token_hash,record_id,expires_at) VALUES(?,?,?) ON CONFLICT(record_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at").bind(await tokenHash(token),id,expiresAt).run();
 return {token,expiresAt};
}
export async function revokePLCShare(id:string){
 if(!await plcRecord(id))throw new PhotoError(404,"PLC record not found.");
 await env.DB!.prepare("DELETE FROM plc_photo_shares WHERE record_id=?").bind(id).run();
}
export async function sharedPLCRecord(token:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 await ensurePLCTables();
 const share=await env.DB!.prepare("SELECT record_id FROM plc_photo_shares WHERE token_hash=? AND expires_at>?").bind(await tokenHash(token),new Date().toISOString()).first<{record_id:string}>();
 return share?plcRecord(share.record_id):null;
}