import {env} from "cloudflare:workers";
import {normal,type TallyVoucher} from "./tally-invoices";
export async function linkedCompany(distributorId:string){
 const row=await env.DB!.prepare("SELECT m.payload FROM tally_debtor_links l JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE l.distributor_id=?").bind(distributorId).first<{payload:string}>();
 if(!row)return "";const company=JSON.parse(row.payload)?.company;return typeof company==="string"?company:"";
}
export async function linkedLedger(distributorId:string,company:string){
 const row=await env.DB!.prepare("SELECT m.payload FROM tally_debtor_links l JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE l.distributor_id=? AND m.company_key=?").bind(distributorId,normal(company)).first<{payload:string}>();
 const data=row?JSON.parse(row.payload):null;
 if(!data||normal(data.company)!==normal(company)||typeof data.ledger!=="string"||!data.ledger.trim())throw Error("A verified Tally company and distributor ledger mapping is required before recording a credit statement.");
 return data.ledger as string;
}
export async function linkedCreditMappings(){
 const rows=await env.DB!.prepare("SELECT l.distributor_id,m.payload FROM tally_debtor_links l JOIN tally_debtor_master m ON m.id=l.debtor_id").all<{distributor_id:string;payload:string}>();
 return rows.results.flatMap(row=>{const data=JSON.parse(row.payload);return typeof data.company==="string"&&typeof data.ledger==="string"?[{distributorId:row.distributor_id,company:data.company,ledger:data.ledger}]:[]});
}
export async function invoiceSource(company:string,guid:string,distributorId:string){
 const configured=await env.DB!.prepare("SELECT company FROM tally_invoice_connector WHERE id=1").first<{company:string}>();
 if(!configured||configured.company!==company)throw Error("A verified Tally company is not configured for this order. Invoice remains pending review.");
 const rows=await env.DB!.prepare("SELECT received_at,payload FROM tally_invoice_snapshots WHERE company=? ORDER BY received_at DESC").bind(company).all<{received_at:number;payload:string}>();
 let voucher:TallyVoucher|undefined,receivedAt=0;
 for(const row of rows.results)for(const v of JSON.parse(row.payload) as TallyVoucher[])if(v.guid===guid&&(!voucher||v.alterId>voucher.alterId||v.alterId===voucher.alterId&&row.received_at>receivedAt)){voucher=v;receivedAt=row.received_at;}
 if(!voucher)throw Error("Invoice GUID is not present in a synchronized Tally snapshot. Keep the DN pending invoice.");
 const link=await env.DB!.prepare("SELECT m.payload FROM tally_debtor_links l JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE l.distributor_id=? AND m.company_key=?").bind(distributorId,normal(company)).first<{payload:string}>();
 if(!link)throw Error("Verified Tally ledger mapping is missing. Keep the invoice pending for Admin review.");
 const ledger=String(JSON.parse(link.payload)?.ledger||"");if(!ledger)throw Error("The mapped Tally ledger has no name. Review it before matching.");
 return {voucher,company,receivedAt,ledger};
}
export async function invoiceCandidates(){
 const data=await env.DB!.prepare("SELECT company,received_at,payload FROM tally_invoice_snapshots ORDER BY received_at DESC LIMIT 12").all<{company:string;received_at:number;payload:string}>();
 const seen=new Set<string>(),list:{company:string;receivedAt:number;guid:string;alterId:number;number:string;date:string;party:string;lines:TallyVoucher["lines"]}[]=[];
 for(const row of data.results)for(const v of JSON.parse(row.payload) as TallyVoucher[]){const key=JSON.stringify([row.company,v.guid]);if(seen.has(key))continue;seen.add(key);list.push({company:row.company,receivedAt:row.received_at,guid:v.guid,alterId:v.alterId,number:v.number,date:v.date,party:v.party,lines:v.lines});}
 return list.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,250);
}