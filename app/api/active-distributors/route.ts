import {response,isOwner} from "../../../lib/state-server";
import {activeAccounts} from "../../../lib/distributor-auth";
export async function GET(req:Request){
 if(!(await isOwner(req)))return response({error:"Admin access only."},403);
 try{return response({distributors:await activeAccounts()});}
 catch{return response({error:"Unable to load active distributors."},503);}
}
