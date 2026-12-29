import {env} from "cloudflare:workers";
import {isOwner} from "./state-server";
import {getStaff} from "./staff-auth";
import {PhotoError,PHOTO_OWNER} from "./product-photo-storage";
import type {State} from "./operations";

type PhotoRow={id:string;owner_id:string;mould_id:string;storage_path:string;content_type:string;size:number;uploaded_at:string;uploaded_by:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function repairActor(req:Request){if(await isOwner(req))return {name:"Admin",role:"Admin"};const staff=await getStaff(req);if(staff?.role==="Production")return {name:staff.username,role:"Production"};throw new PhotoError(403,"Admin or Production login required for mould photos.")}
async function table(){await env.DB!.prepare("CREATE TABLE IF NOT EXISTS mould_repair_photos(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,mould_id TEXT NOT NULL,storage_path TEXT NOT NULL,content_type TEXT NOT NULL,size INTEGER NOT NULL,uploaded_at TEXT NOT NULL,uploaded_by TEXT NOT NULL)").run()}
export async function saveMouldPhoto(row:PhotoRow){await table();await env.DB!.prepare("INSERT INTO mould_repair_photos(id,owner_id,mould_id,storage_path,content_type,size,uploaded_at,uploaded_by) VALUES(?,?,?,?,?,?,?,?)").bind(row.id,row.owner_id,row.mould_id,row.storage_path,row.content_type,row.size,row.uploaded_at,row.uploaded_by).run()}
export async function mouldPhoto(id:unknown){if(typeof id!=="string"||!uuid.test(id))return null;await table();return env.DB!.prepare("SELECT * FROM mould_repair_photos WHERE id=? AND owner_id=?").bind(id,PHOTO_OWNER).first<PhotoRow>()}
export async function requireMouldRepairPhotos(s:State,mouldId:unknown,ids:unknown){
 if(!Array.isArray(ids)||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!uuid.test(id)))throw new PhotoError(400,"Attach up to three valid mould photos.");
 for(const id of ids){const photo=await mouldPhoto(id);if(!photo||photo.mould_id!==mouldId||s.mouldRepairs?.some(r=>r.photoIds.includes(id)))throw new PhotoError(400,"Choose a photo uploaded for this mould and not already used in a repair.")}
}