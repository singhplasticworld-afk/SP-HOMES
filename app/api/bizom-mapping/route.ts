import {bizomTeam} from "../../../lib/bizom-team";
import {isOwner,response} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {directoryRows,directoryMappings,sourceSKUs,saveMapping} from "../../../lib/bizom-directory-server";
import {employees,dists,products} from "../../../lib/company-sales-server";
import {mappedSKU} from "../../../lib/bizom-directory";
async function read(){
 const [dir,maps,skus,es,ds,ps]=await Promise.all([directoryRows(),directoryMappings(),sourceSKUs(),employees(),dists(),products()]);
 return {team:bizomTeam(dir.groups),groups:dir.groups,maps,employees:es.map(({id,name,username,status})=>({id,name,username,status})),accounts:ds,products:ps.map(({code,name,dealerRate})=>({code,name,dealerRate})),skus:skus.map(s=>{const p=mappedSKU(s.code,ps,maps);return {...s,target:p?.code??null,dp:p?.dealerRate??null,exact:p?.code===s.code}})};
}
export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin login required."},401);
 try{return response(await read())}catch(e){console.error("Bizom mapping read failed",e instanceof Error?e.message:"error");return response({error:"Unable to load mapping directory."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin login required."},401);
 try{const raw=await req.text();if(raw.length>10000)return response({error:"Request too large."},413);const a=JSON.parse(raw);const [dir,ds,es,ps]=await Promise.all([directoryRows(),dists(),employees(),products()]);await saveMapping(a,dir.groups,ds,es,ps);return response(await read())}catch(e){return response({error:e instanceof Error&&!/D1_ERROR|SQLITE/i.test(e.message)?e.message:"Unable to save mapping."},400)}
}
