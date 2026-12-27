import {env} from "cloudflare:workers";
import {directoryRows} from "./bizom-directory-server";
import {bizomTeam} from "./bizom-team";
import {zeroPolicy} from "./company-sales";

/**
 * One-time owner-initiated deployment provisioning. Only the server's
 * secret binding supplies the fixed salted hashes and unique account IDs.
 * No request parameter can create an account or select a password.
 * Existing accounts are never updated, including on retries.
 */
export async function provisionBizomTeam(){
 const raw=env.BIZOM_TEAM_PROVISION;
 if(!raw)return;
 const db=env.DB!;
 const entries=JSON.parse(raw) as Record<string,{id:string;salt:string;hash:string}>;
 const {groups}=await directoryRows();
 const team=bizomTeam(groups);
 const now=Date.now();
 const present=await db.prepare("SELECT id, username FROM company_salesmen WHERE username IN (?,?,?,?,?)").bind(...team.map(p=>p.username.toLowerCase())).all<{id:string;username:string}>();
 if(present.results.length){
  if(present.results.length===team.length && present.results.every(r=>entries[r.username]?.id===r.id))return;
  throw Error("Existing username conflict; no accounts changed");
 }
 const legacy=await db.prepare("SELECT username FROM sfa_salesmen WHERE username IN (?,?,?,?,?)").bind(...team.map(p=>p.username.toLowerCase())).all();
 if(legacy.results.length)throw Error("Existing legacy username conflict; no accounts changed");
 if(team.length!==Object.keys(entries).length||team.some(p=>{const v=entries[p.username.toLowerCase()];return !v||!/^[0-9a-f-]{36}$/.test(v.id)||!/^[0-9a-f]{64}$/.test(v.salt)||!/^[0-9a-f]{64}$/.test(v.hash)}))throw Error("Invalid provisioning configuration");
 const unmatched=team.flatMap(p=>p.firms.filter(f=>!f.groupId).map(f=>f.code));
 if(unmatched.length)throw Error("Unresolved Bizom distributor codes "+[...new Set(unmatched)].join(", "));
 const statements:D1PreparedStatement[]=[];
 for(const p of team){
  const username=p.username.toLowerCase(),v=entries[username];
  statements.push(db.prepare("INSERT INTO company_salesmen(id,username,name,phone,territory,salt,password_hash,status,assignments,policy,created_at) VALUES(?,?,?,?,?,?,?,'active','[]',?,?)").bind(v.id,username,p.name,"",p.area||"West",v.salt,v.hash,JSON.stringify(zeroPolicy),now));
  for(const f of p.firms)statements.push(db.prepare("INSERT INTO bizom_mapping(kind,source_id,target_id,updated_at) VALUES('employee',?,?,?)").bind(f.groupId,v.id,now));
 }
 statements.push(db.prepare("INSERT INTO company_sales_revision(id,revision) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET revision=revision+1"));
 await db.batch(statements);
 console.info("Bizom team provisioned: five accounts, 54 assignments");
}
