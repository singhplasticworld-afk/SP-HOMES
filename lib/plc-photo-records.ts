import {env} from "cloudflare:workers";
import {isOwner,getState} from "./state-server";
import {getStaff} from "./staff-auth";
import {approvedMappings,manufacturing} from "./manufacturing";
import {PHOTO_OWNER,PhotoError} from "./product-photo-storage";

export type PLCPage={path:string;contentType:string;size:number};
export type PLCMetrics={productWeightG:number|null;stdWeightG:number|null;rejectedPcs:number|null;rejectedWeightG:number|null;runnerWeightKg:number|null;lumpsWeightKg:number|null};
export type PLCStandard={productWeightG:number;runnerWeightG:number;cycleSec:number};
export type PLCRecordKind="record"|"standard";
export type PLCStoredPage=PLCPage&{pageNumber?:number};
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
type PLCContents={pages:PLCStoredPage[];metrics:PLCMetrics|null;kind?:PLCRecordKind;standard?:PLCStandard|null};
const plcContents=(row:PLCRow):PLCStoredPage[]|PLCContents=>JSON.parse(row.pages_json) as PLCStoredPage[]|PLCContents;
export const plcPages=(row:PLCRow):PLCStoredPage[]=>{const contents=plcContents(row);return Array.isArray(contents)?contents:contents.pages};
export const plcMetrics=(row:PLCRow):PLCMetrics|null=>{const contents=plcContents(row);return Array.isArray(contents)?null:contents.metrics||null};
export const plcKind=(row:PLCRow):PLCRecordKind=>{const contents=plcContents(row);return Array.isArray(contents)?"record":contents.kind==="standard"?"standard":"record"};
export const plcStandard=(row:PLCRow):PLCStandard|null=>{const contents=plcContents(row);return Array.isArray(contents)?null:contents.standard||null};
export const plcContentsJSON=(pages:PLCStoredPage[],metrics:PLCMetrics|null,kind:PLCRecordKind="record",standard:PLCStandard|null=null)=>JSON.stringify(kind==="standard"?{pages,metrics:null,kind,standard}:{pages,metrics});
export const publicPLCRecord=(row:PLCRow)=>({id:row.id,code:row.code,productName:row.product_name,mappingId:row.mapping_id,machine:row.machine,mould:row.mould,createdAt:row.created_at,createdBy:row.created_by,pageCount:plcPages(row).length,pageNumbers:plcPages(row).map((page,index)=>page.pageNumber||index+1),metrics:plcMetrics(row),kind:plcKind(row),standard:plcStandard(row),sharedUntil:row.shared_until||null});
export async function plcRecords(kind:PLCRecordKind="record"){
 await ensurePLCTables();
 const now=new Date().toISOString();
 const result=await env.DB!.prepare("SELECT r.*,(SELECT MAX(expires_at) FROM plc_photo_shares WHERE record_id=r.id AND expires_at>?) AS shared_until FROM plc_photo_records r WHERE r.owner_id=? AND r.pages_json<>'[]' AND COALESCE(json_extract(r.pages_json,'$.kind'),'record')=? ORDER BY r.created_at DESC LIMIT 100").bind(now,PHOTO_OWNER,kind).all<PLCRow>();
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
  const mapping=approvedMappings(state,code).find(x=>x.id===mappingId);
  if(!mapping)throw new PhotoError(400,"Select an approved machine–mould mapping for this product.");
  const machine=m.machines.find(x=>x.id===mapping.machineId),mould=m.moulds.find(x=>x.id===mapping.mouldId);
  return {productName:String(product.name),machine:String(machine?.name||mapping.machineId),mould:String(mould?.name||mapping.mouldId)};
 }
 const machine=machineName.trim();
 if(machine.length>120)throw new PhotoError(400,"Machine name is too long.");
 return {productName:String(product.name),machine,mould:""};
}
const decimal=(raw:FormDataEntryValue|null,label:string,max:number)=>{
 if(raw===null||String(raw).trim()==="")return null;
 if(typeof raw!=="string"||!/^\d+(?:\.\d{1,3})?$/.test(raw.trim()))throw new PhotoError(400,`${label} must be a positive number with up to three decimal places.`);
 const n=Number(raw);if(!Number.isFinite(n)||n<0||n>max)throw new PhotoError(400,`${label} is out of range.`);
 return n;
};
export async function plcRecordedMetrics(form:FormData,code:string):Promise<PLCMetrics|null>{
 const productWeightG=decimal(form.get("productWeightG"),"Product weight",1000000);
 if(productWeightG===0)throw new PhotoError(400,"Product weight must be greater than zero when entered.");
 const runnerWeightKg=decimal(form.get("runnerWeightKg"),"Runner weight",1000000);
 const lumpsWeightKg=decimal(form.get("lumpsWeightKg"),"Lumps generated",1000000);
 const rejectedRaw=form.get("rejectedPcs");let rejectedPcs:number|null=null;
 if(rejectedRaw!==null&&String(rejectedRaw).trim()!==""){
  if(typeof rejectedRaw!=="string"||!/^\d+$/.test(rejectedRaw.trim())||!Number.isSafeInteger(Number(rejectedRaw))||Number(rejectedRaw)>1000000)throw new PhotoError(400,"Rejected PCS must be a whole number from 0 to 1,000,000.");
  rejectedPcs=Number(rejectedRaw);
 }
 let stdWeightG:number|null=null;
 if(code){const {state}=await getState(),product=state.products.find(p=>p.code===code);if(!product)throw new PhotoError(400,"Select a valid product for standard weight.");const weight=Number(product.stdWeightG);if(Number.isFinite(weight)&&weight>0&&weight<=1000000)stdWeightG=weight}
 if(rejectedPcs!==null&&rejectedPcs>0&&stdWeightG===null)throw new PhotoError(400,"Set this product’s standard weight in Product Master to calculate rejected weight.");
 if(!code&&productWeightG===null&&runnerWeightKg===null&&lumpsWeightKg===null&&rejectedPcs===null)return null;
 const rejectedWeightG=rejectedPcs===0?0:stdWeightG!==null&&rejectedPcs!==null?Math.round(stdWeightG*rejectedPcs*1000)/1000:null;
 return {productWeightG,stdWeightG,rejectedPcs,rejectedWeightG,runnerWeightKg,lumpsWeightKg};
}
export function plcStandardValues(form:FormData):PLCStandard{
 const productWeightG=decimal(form.get("standardProductWeightG"),"Standard product weight",1000000);
 const runnerWeightG=decimal(form.get("standardRunnerWeightG"),"Standard runner weight",1000000);
 const cycleSec=decimal(form.get("standardCycleSec"),"Standard cycle time",1000000);
 if(productWeightG===null||productWeightG<=0)throw new PhotoError(400,"Enter product weight in g/PCS greater than zero.");
 if(runnerWeightG===null)throw new PhotoError(400,"Enter runner weight in g per cycle; use 0 if none.");
 if(cycleSec===null||cycleSec<=0)throw new PhotoError(400,"Enter cycle time in seconds greater than zero.");
 return {productWeightG,runnerWeightG,cycleSec};
}
export async function savePLCRecord(row:PLCRow){
 await ensurePLCTables();
 await env.DB!.prepare("INSERT INTO plc_photo_records(id,owner_id,code,product_name,mapping_id,machine,mould,created_at,created_by,pages_json) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(row.id,row.owner_id,row.code,row.product_name,row.mapping_id,row.machine,row.mould,row.created_at,row.created_by,row.pages_json).run();
}
export async function updatePLCPages(id:string,pages:PLCStoredPage[],metrics:PLCMetrics|null=null,kind:PLCRecordKind="record",standard:PLCStandard|null=null){
 const result=await env.DB!.prepare("UPDATE plc_photo_records SET pages_json=? WHERE id=? AND owner_id=?").bind(plcContentsJSON(pages,metrics,kind,standard),id,PHOTO_OWNER).run();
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