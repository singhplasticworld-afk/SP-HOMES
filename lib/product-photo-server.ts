import {env} from "cloudflare:workers";
import {isOwner,getState} from "./state-server";
import {distributor} from "./distributor-auth";
import {getStaff} from "./staff-auth";
import {companyEmployee} from "./company-sales-server";
import {salesman} from "./sfa-server";
import {PHOTO_OWNER,PhotoError} from "./product-photo-storage";

export type PhotoRecord={id:string;owner_id:string;storage_path:string;original_filename:string;content_type:string;size:number;created_at:string;is_deleted:number};
export const validPhotoId=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
export async function ensurePhotoTable(){
 await env.DB!.prepare("CREATE TABLE IF NOT EXISTS product_photos(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,storage_path TEXT NOT NULL,original_filename TEXT NOT NULL,content_type TEXT NOT NULL,size INTEGER NOT NULL,created_at TEXT NOT NULL,is_deleted INTEGER NOT NULL DEFAULT 0)").run();
}
export async function photoRecord(id:unknown){
 if(!validPhotoId(id))return null;
 await ensurePhotoTable();
 return env.DB!.prepare("SELECT * FROM product_photos WHERE id=? AND owner_id=? AND is_deleted=0").bind(id,PHOTO_OWNER).first<PhotoRecord>();
}
export async function savePhotoRecord(r:PhotoRecord){
 await ensurePhotoTable();
 await env.DB!.prepare("INSERT INTO product_photos(id,owner_id,storage_path,original_filename,content_type,size,created_at,is_deleted) VALUES(?,?,?,?,?,?,?,0)").bind(r.id,r.owner_id,r.storage_path,r.original_filename,r.content_type,r.size,r.created_at).run();
}
export async function requireProductPhoto(id:unknown){
 if(!await photoRecord(id))throw new PhotoError(400,"Upload a valid product photo before saving.");
}
export async function productPhotoAccess(req:Request):Promise<"admin"|"catalogue"|null>{
 if(await isOwner(req))return "admin";
 if(await getStaff(req)||await distributor(req)||await companyEmployee(req)||await salesman(req))return "catalogue";
 return null;
}
export async function photoIsAttached(id:string){const {state}=await getState();return state.products.some(p=>p.photoId===id)}