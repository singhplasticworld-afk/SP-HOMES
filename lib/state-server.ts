import {env} from "cloudflare:workers";
import {chatOwner,adminSessionActive} from "./admin-auth";
import {initial,normalize,type State} from "./operations";
import {applyRackImport} from "./rack-import";
import {rackImportId} from "./rack-import-data";
import {applyWeightImport} from "./weight-import";
import {weightImportId} from "./weight-import-data";
import {applyColourImport,recordColourReview} from "./colour-import";
import {colourImportId} from "./colour-import-data";
// Never emit legacy distributor-private preferences through general state APIs.
// They are now kept in a separate account-scoped table; old JSON is retained for rollback.
export const response=(data:unknown,status=200)=>new Response(JSON.stringify(data,(key,value)=>key==="distributorPortal"?undefined:value)??"null",{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export const isOwner=async(req:Request)=>chatOwner(req.headers)||await adminSessionActive(req.headers);
export const isSignedIn=(req:Request)=>!!req.headers.get("oai-authenticated-user-id")&&!!req.headers.get("oai-authenticated-user-email");
async function readWithMasterImports(){
 const db=env.DB!;
 for(let attempt=0;attempt<5;attempt++){
  const row=await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first<{revision:number,payload:string}>();
  if(!row)return null;
  const state=JSON.parse(row.payload) as State;
  if(state.rackMappingImport?.id===rackImportId&&state.weightMappingImport?.id===weightImportId&&state.colourMappingImport?.id===colourImportId&&state.colourMappingImport.reviewDetails)return {revision:row.revision,state};
  const updated=recordColourReview(applyColourImport(applyWeightImport(applyRackImport(state))));
  if(await saveState(updated,row.revision)){
   console.info("Approved master imports completed",JSON.stringify({rack:updated.rackMappingImport,weight:updated.weightMappingImport,colour:updated.colourMappingImport}));
   return {revision:row.revision+1,state:updated};
  }
 }
 throw Error("Master import could not acquire current revision; retry.");
}
// On an ordinary page startup, complete only the fixed owner-authorized import.
// No request parameters, cookies, session or caller data can change its contents.
export async function ensureMasterImports(){await readWithMasterImports();}
export async function getState(){
 const db=env.DB!;
 await db.prepare("INSERT OR IGNORE INTO operations_state(id,revision,payload) VALUES(1,0,?)").bind(JSON.stringify(initial())).run();
 const row=await readWithMasterImports();
 if(!row)throw Error("Database state unavailable.");
 return {revision:row.revision,state:normalize(row.state)};
}
export async function saveState(state:State,revision:number){
 const q=await env.DB!.prepare("UPDATE operations_state SET revision=?,payload=? WHERE id=1 AND revision=?").bind(revision+1,JSON.stringify(state),revision).run();
 return !!q.meta.changes;
}
