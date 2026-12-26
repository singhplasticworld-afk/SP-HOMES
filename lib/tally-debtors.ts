// Master data only. Never import balances, passwords, transactions, prices or stocks.
export const DEBTOR_GROUP="SP HOMES Debtors";
export const debtorHeaders=["Tally Company","Ledger Group","Tally Ledger Name","Ledger GUID","Firm Name","Contact Person","Address","City / State","PIN Code","GSTIN","Contact Number"] as const;
export const debtorKeys=["company","group","ledger","guid","firm","person","address","city","pin","gstin","contact"] as const;
export type Debtor=Record<typeof debtorKeys[number],string>;
export type ImportedDebtor=Debtor&{id:string;importedAt:number;distributorId?:string};
export type AccountInfo={id:string;firm:string;contact:string;city:string;username:string;status:string};
export type PreviewRow={row:number;data:Debtor;status:"New"|"Already imported"|"Conflict"|"Invalid";reason:string};
export const norm=(v:string)=>v.trim().replace(/\s+/g," ").toLowerCase();
const nameKey=(v:string)=>norm(v).replace(/[^\p{L}\p{N}]/gu,"");
export const identity=(v:Debtor)=>({company:norm(v.company),ledger:norm(v.ledger),guid:norm(v.guid)});
export function cleanDebtor(raw:unknown):Debtor{
 if(!raw||typeof raw!=="object")throw Error("Enter a valid ledger row.");
 const record=raw as Record<string,unknown>;
 const result={} as Debtor;
 const max=[150,100,150,150,150,150,600,150,20,15,50];
 debtorKeys.forEach((k,i)=>{
  const v=record[k];
  if(v!==undefined&&v!==null&&typeof v!=="string")throw Error(debtorHeaders[i]+" must be text.");
  const s=String(v??"").trim();
  if(s.length>max[i]||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))throw Error(debtorHeaders[i]+" is too long or contains invalid characters.");
  result[k]=s;
 });
 if(!result.company||!result.ledger)throw Error("Tally Company and Tally Ledger Name are required.");
 if(norm(result.group)!==norm(DEBTOR_GROUP))throw Error("Only the SP HOMES Debtors ledger group is allowed.");
 result.gstin=result.gstin.toUpperCase();
 if(result.gstin&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{3}$/.test(result.gstin))throw Error("GSTIN must be a valid 15-character GST number or blank.");
 return result;
}
export function matchAccounts(row:Debtor,accounts:AccountInfo[]){
 const names=[nameKey(row.firm),nameKey(row.ledger)].filter(Boolean),phone=row.contact.replace(/\D/g,"");
 return accounts.filter(a=>names.includes(nameKey(a.firm))||(phone.length>=10&&a.contact.replace(/\D/g,"").slice(-10)===phone.slice(-10)));
}
const same=(a:Debtor,b:Debtor)=>debtorKeys.every(k=>a[k]===b[k]);
export function previewDebtors(raw:unknown,existing:ImportedDebtor[]):PreviewRow[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>500)throw Error("Upload 1–500 ledger rows per import.");
 const rows:PreviewRow[]=raw.map((v,i)=>{
  try{return {row:i+1,data:cleanDebtor(v),status:"New",reason:"Ready to import"}}catch(e){const data={} as Debtor;for(const k of debtorKeys)data[k]=typeof v?.[k]==="string"?v[k].slice(0,600):"";return {row:i+1,data,status:"Invalid",reason:(e as Error).message}}
 });
 const counts=new Map<string,number>();
 for(const r of rows){if(r.status!=="New")continue;const x=identity(r.data);for(const k of [JSON.stringify(["name",x.company,x.ledger]),...(x.guid?[JSON.stringify(["guid",x.company,x.guid])]:[])])counts.set(k,(counts.get(k)||0)+1)}
 for(const r of rows){
  if(r.status!=="New")continue;
  const x=identity(r.data),keys=[JSON.stringify(["name",x.company,x.ledger]),...(x.guid?[JSON.stringify(["guid",x.company,x.guid])]:[])];
  if(keys.some(k=>(counts.get(k)||0)>1)){r.status="Conflict";r.reason="Duplicate ledger name or GUID in this upload. Keep one correct row.";continue}
  const found=existing.filter(e=>{const y=identity(e);return x.company===y.company&&(x.ledger===y.ledger||!!x.guid&&x.guid===y.guid)});
  if(found.length){r.status=found.length===1&&same(r.data,found[0])?"Already imported":"Conflict";r.reason=r.status==="Already imported"?"Identical master already saved; skipped.":"Existing ledger identity has different details. No existing data will be overwritten.";continue}
 }
 return rows;
}
// Parse tab-separated Excel clipboard or CSV, including quoted, multi-line addresses.
export function parseDelimited(input:string):string[][]{
 const s=input.replace(/^\uFEFF/,"");const delim=s.split(/\r?\n/,1)[0].includes("\t")?"\t":",";
 const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
 for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++}else quoted=false}else cell+=c;continue}if(c==='"'&&cell===""){quoted=true;continue}if(c===delim){row.push(cell);cell="";continue}if(c==="\r"||c==="\n"){if(c==="\r"&&s[i+1]==="\n")i++;row.push(cell);rows.push(row);row=[];cell="";continue}cell+=c}
 if(quoted)throw Error("Unclosed quoted field in CSV. Save the Excel file again.");
 if(cell||row.length){row.push(cell);rows.push(row)}return rows;
}
export function rowsFromGrid(grid:string[][]):Debtor[]{
 const index=grid.findIndex(row=>debtorHeaders.every(header=>row.some(v=>norm(v||"")===norm(header))));
 if(index<0)throw Error("Template headers not found. Copy the data into the Debtor Master Excel template without renaming the columns.");
 const header=grid[index],positions=debtorHeaders.map(h=>header.findIndex(v=>norm(v||"")===norm(h)));
 const rows=grid.slice(index+1).filter(row=>positions.some(i=>(row[i]||"").trim())).map(row=>Object.fromEntries(debtorKeys.map((k,i)=>[k,row[positions[i]]||""])) as Debtor);
 if(!rows.length)throw Error("No ledger data found. Fill the template starting on row 2.");
 if(rows.length>500)throw Error("Import at most 500 ledger rows per file.");return rows;
}
