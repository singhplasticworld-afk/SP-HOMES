import {env} from "cloudflare:workers";
import {isOwner,response} from "../../../lib/state-server";
import {sameOrigin,passwordHash,normalizeUsername} from "../../../lib/distributor-auth";
import {directoryRows} from "../../../lib/bizom-directory-server";
import {bizomTeam} from "../../../lib/bizom-team";
import {zeroPolicy} from "../../../lib/company-sales";

export async function POST(req:Request){
 if(!sameOrigin(req)||!await isOwner(req))return response({error:"Admin login required."},403);
 const db=env.DB!, now=Date.now();
 try{
  const {groups}=await directoryRows();
  const team=bizomTeam(groups);
  const raw=await req.text();
  if(raw.length>2048)return response({error:"Invalid request."},400);
  const body=JSON.parse(raw);
  if(body.action!=="enableTeam")return response({error:"Invalid action."},400);
  const statements=[];
  for(const person of team){
   const username=normalizeUsername(person.username);
   const pw=body.passwords?.[person.username];
   if(typeof pw!=="string"||!/^[a-f0-9]{32}$/.test(pw))return response({error:"Invalid password format."},400);
   if(await db.prepare("SELECT id FROM company_salesmen WHERE username=? UNION ALL SELECT id FROM sfa_salesmen WHERE username=?").bind(username,username).first())
    return response({error:"Login already exists. No accounts changed."},409);
   const id=crypto.randomUUID(),salt=crypto.randomUUID();
   statements.push(db.prepare("INSERT INTO company_salesmen(id,username,name,phone,territory,salt,password_hash,status,assignments,policy,created_at) VALUES(?,?,?,?,?,?,?,'active','[]',?,?)")
    .bind(id,username,person.name,"",person.area||"West",salt,await passwordHash(pw,salt),JSON.stringify(zeroPolicy),now));
   for(const f of person.firms){
    if(!f.groupId)return response({error:"Check distributor identity for "+f.code+" before activation."},409);
    statements.push(db.prepare("INSERT INTO bizom_mapping(kind,source_id,target_id,updated_at) VALUES('employee',?,?,?)").bind(f.groupId,id,now));
   }
  }
  statements.push(db.prepare("INSERT INTO company_sales_revision(id,revision) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET revision=revision+1"));
  await db.batch(statements);
  return response({ok:true});
 }catch{return response({error:"Activation failed. Refresh to check account status."},500)}
}
