import {env} from "cloudflare:workers";
import {directoryRows} from "./bizom-directory-server";
import {bizomTeam} from "./bizom-team";

// Owner-deployed, server-only one-time provisioning. The request itself
// supplies no account fields. Never overwrite an existing login or mapping.
export async function provisionDistributor(){
 const raw=env.DISTRIBUTOR_PROVISION;
 if(!raw)return;
 const v=JSON.parse(raw) as {id:string;username:string;code:string;firm:string;salt:string;hash:string;contact:string;city:string};
 if(!/^[0-9a-f-]{36}$/.test(v.id)||!/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(v.username)||!/^[0-9a-f]{64}$/.test(v.salt)||!/^[0-9a-f]{64}$/.test(v.hash)||typeof v.code!=="string"||typeof v.firm!=="string"||typeof v.contact!=="string"||v.contact.length>50||typeof v.city!=="string"||v.city.length>150)throw Error("Invalid distributor provision configuration");
 const db=env.DB!;
 const {groups}=await directoryRows();
 const norm=(s:string)=>s.trim().toUpperCase().replace(/\s+/g," ");
 const matches=groups.filter(g=>norm(g.name)===norm(v.firm)||norm(g.code)===norm(v.code));
 if(matches.length!==1||norm(matches[0].name)!==norm(v.firm)||norm(matches[0].code)!==norm(v.code))throw Error("Distributor identity needs review");
 const g=matches[0];
 const assigned=bizomTeam(groups).some(p=>p.firms.some(f=>f.groupId===g.id&&f.code===v.code));
 if(!assigned)throw Error("Distributor has no verified Bizom assignment");
 const linked=await db.prepare("SELECT target_id FROM bizom_mapping WHERE kind='distributor' AND source_id=?").bind(g.id).first<{target_id:string}>();
 const existing=await db.prepare("SELECT id,status FROM distributors WHERE username=? OR lower(trim(firm))=lower(trim(?))").bind(v.username,g.name).all<{id:string;status:string}>();
 if(existing.results.length||linked){
  if(existing.results.length===1&&existing.results[0].id===v.id&&linked?.target_id===v.id)return;
  throw Error("Distributor already has an account or link; no records changed");
 }
 const now=Date.now();
 await db.batch([
  db.prepare("INSERT INTO distributors(id,username,firm,contact,city,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,'active',?)").bind(v.id,v.username,g.name,v.contact,v.city,v.salt,v.hash,now),
  db.prepare("INSERT INTO bizom_mapping(kind,source_id,target_id,updated_at) VALUES('distributor',?,?,?)").bind(g.id,v.id,now),
  db.prepare("INSERT INTO company_sales_revision(id,revision) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET revision=revision+1")
 ]);
 console.info("Distributor account provisioned and linked to "+v.code+" ("+g.count+" active outlets)");
}
