import {response,isOwner} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {staffAccounts,saveStaff,disableStaff} from "../../../lib/staff-auth";
export async function GET(req:Request){if(!(await isOwner(req)))return response({error:"Owner access only."},403);try{return response({accounts:await staffAccounts()})}catch{return response({error:"Unable to load department logins."},503)}}
export async function POST(req:Request){
 if(!(await isOwner(req))||!sameOrigin(req))return response({error:"Owner access only."},403);
 try{const a=await req.json() as Record<string,unknown>;
 if(a.action==="save")await saveStaff(a.role,a.username,a.password);
 else if(a.action==="disable")await disableStaff(a.role);
 else return response({error:"Invalid action."},400);
 return response({accounts:await staffAccounts()});
 }catch(e){return response({error:e instanceof Error&&/^(Login ID|Password|Invalid department)/.test(e.message)?e.message:"Unable to update department login."},400)}
}
