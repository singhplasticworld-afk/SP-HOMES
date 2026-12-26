import {env} from "cloudflare:workers";
import {accounts,normalizeUsername,passwordHash} from "./distributor-auth";
import {identity,previewDebtors,matchAccounts,type ImportedDebtor,type Debtor} from "./tally-debtors";
const db=()=>env.DB!;
export async function importedDebtors():Promise<ImportedDebtor[]>{
 const q=await db().prepare("SELECT m.id,m.payload,m.imported_at,l.distributor_id FROM tally_debtor_master m LEFT JOIN tally_debtor_links l ON l.debtor_id=m.id ORDER BY m.company_key,m.ledger_key").all<{id:string;payload:string;imported_at:number;distributor_id:string|null}>();
 return q.results.map(r=>({...JSON.parse(r.payload) as Debtor,id:r.id,importedAt:r.imported_at,...(r.distributor_id?{distributorId:r.distributor_id}:{})}));
}
export async function debtorData(){const [rows,logins]=await Promise.all([importedDebtors(),accounts()]);return {rows,accounts:logins}}
export async function previewImport(rows:unknown){return previewDebtors(rows,await importedDebtors())}
export async function importDebtors(rows:unknown){
 const preview=await previewImport(rows);const valid=preview.filter(r=>r.status==="New");let inserted=0;
 for(let i=0;i<valid.length;i+=50){
  const batch=valid.slice(i,i+50).map(({data})=>{const x=identity(data);return db().prepare("INSERT OR IGNORE INTO tally_debtor_master(id,company_key,ledger_key,guid_key,payload,imported_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),x.company,x.ledger,x.guid,JSON.stringify(data),Date.now())});
  const result=await db().batch(batch);inserted+=result.reduce((n,r)=>n+(r.meta.changes||0),0);
 }
 return {inserted,skipped:preview.length-inserted,preview,...await debtorData()};
}
const requireRow=async(id:unknown)=>{if(typeof id!=="string")throw Error("Choose an imported ledger.");const row=(await importedDebtors()).find(r=>r.id===id);if(!row)throw Error("Imported ledger not found.");if(row.distributorId)throw Error("Ledger is already linked. Existing mapping remains unchanged.");return row};
export async function linkDebtor(debtorId:unknown,distributorId:unknown){
 const row=await requireRow(debtorId);
 if(typeof distributorId!=="string"||!(await accounts()).some(a=>a.id===distributorId))throw Error("Select an existing distributor login.");
 const result=await db().prepare("INSERT OR IGNORE INTO tally_debtor_links(debtor_id,distributor_id,linked_at) VALUES(?,?,?)").bind(row.id,distributorId,Date.now()).run();
 if(!result.meta.changes)throw Error("This ledger or distributor is already linked. No existing link was changed.");
 return debtorData()
}
const hex=(a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,"0")).join("");
export async function createDebtorLogin(a:Record<string,unknown>){
 const row=await requireRow(a.debtorId),logins=await accounts();
 if(matchAccounts(row,logins).length)throw Error("Possible existing distributor login found. Link the existing login instead of creating a duplicate.");
 const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";
 if(!/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(username))throw Error("Login ID: 4–40 letters, digits, dot, dash or underscore.");
 if(password.length<10||password.length>128)throw Error("Password must contain 10–128 characters.");
 if(logins.some(x=>x.username===username))throw Error("Login ID already exists.");
 const firm=row.firm||row.ledger;
 const field=(v:unknown,max:number,label:string)=>{const s=typeof v==="string"?v.trim():"";if(!s||s.length>max)throw Error("Enter valid "+label+".");return s};
 const city=field(row.city||a.city,150,"city / state"),contact=field(row.contact||a.contact,50,"contact number");
 if(matchAccounts({...row,contact,firm},logins).length)throw Error("Matching distributor exists. Link the existing login.");
 const id=crypto.randomUUID(),salt=hex(crypto.getRandomValues(new Uint8Array(32))),digest=await passwordHash(password,salt),now=Date.now();
 // Strict INSERTs share one transaction; an existing mapping or username causes complete rollback.
 try{await db().batch([
 db().prepare("INSERT INTO distributors(id,username,firm,contact,city,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,username,firm,contact,city,salt,digest,"active",now),
 db().prepare("INSERT INTO tally_debtor_links(debtor_id,distributor_id,linked_at) VALUES(?,?,?)").bind(row.id,id,now)
 ])}catch{throw Error("Unable to create the linked account. It may already exist. Refresh and check existing logins.")}
 return debtorData();
}
