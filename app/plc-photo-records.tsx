"use client";
// Blob camera previews and signed-in photo routes must render without Next's remote image proxy.
import {useEffect,useRef,useState} from "react";
import {Camera,Share2,Copy,ShieldX,ChevronDown} from "lucide-react";
import type {State} from "../lib/operations";
import type {PLCMetrics} from "../lib/plc-photo-records";
import {plcPageLabel} from "../lib/plc-page-labels";
import {rejectedWeightDisplay} from "../lib/plc-weight-format";
import {PLCWeightFields,PLCWeightSummary,blankPLCWeightDraft,type PLCWeightDraft} from "./plc-weight-fields";
import {whatsappLink} from "../lib/order-share";
import {uploadForm,uploadErrorMessage} from "../src/utils/upload";
import {prepareProcessPhoto} from "../src/utils/process-photo";

type Ready={blob:Blob;name:string;preview:string};
type RecordCard={id:string;code:string;productName:string;mappingId:string;machine:string;mould:string;createdAt:string;createdBy:string;pageCount:number;pageNumbers?:number[];metrics?:PLCMetrics|null;sharedUntil:string|null};
type Share={id:string;url:string;expiresAt:string};
const when=(value:string)=>new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
function SavedPLCImage({src,alt,testId}:{src:string;alt:string;testId:string}){
 const [failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 return failed?<div className="warning" role="alert" data-testid={testId+"-error"}>This PLC page could not load. <button type="button" className="secondary" data-testid={testId+"-retry"} onClick={()=>{setAttempt(n=>n+1);setFailed(false)}}>Retry photo</button></div>:<img src={src+(attempt?`?retry=${attempt}`:"")} alt={alt} loading="lazy" data-testid={testId} onError={()=>setFailed(true)}/>;
}

export default function PLCPhotoRecords({state}:{state:State}){
 const [ready,setReady]=useState<(Ready|null)[]>([null,null,null,null,null]);
 const [draft,setDraft]=useState<PLCWeightDraft>(blankPLCWeightDraft);
 const [rows,setRows]=useState<RecordCard[]>([]),[loading,setLoading]=useState(true),[showCapture,setShowCapture]=useState(true),[openId,setOpenId]=useState(""),[share,setShare]=useState<Share|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const previews=useRef<string[]>([]),count=ready.filter(Boolean).length;
 const product=state.products.find(p=>p.code===draft.code),std=Number(product?.stdWeightG),rejected=Number(draft.rejectedPcs);
 const invalidRejected=draft.rejectedPcs!==""&&(!/^\d+$/.test(draft.rejectedPcs)||!Number.isSafeInteger(rejected)||rejected>1000000||rejected>0&&!(std>0));
 useEffect(()=>{let live=true;fetch("/api/plc-records",{cache:"no-store"}).then(async r=>{const d=await r.json() as {records?:RecordCard[];error?:string};if(!r.ok)throw Error(d.error||"Unable to load PLC records.");if(live)setRows(d.records||[])}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Unable to load PLC records.")}).finally(()=>{if(live)setLoading(false)});return ()=>{live=false;previews.current.forEach(URL.revokeObjectURL)}},[]);
 async function choosePage(index:number,file?:File){if(!file)return;setBusy(true);setError("");try{const {blob,name}=await prepareProcessPhoto(file),preview=URL.createObjectURL(blob);previews.current.push(preview);setReady(old=>old.map((v,i)=>i===index?{blob,name,preview}:v))}catch(e){setError(e instanceof Error?e.message:"Could not prepare this photo.")}finally{setBusy(false)}}
 async function save(){if(busy||!count)return;setBusy(true);setError("");setNotice("");try{
  const selected=ready.flatMap((file,index)=>file?[{blob:file.blob,name:file.name,pageNumber:index+1}]:[]);
  const response=await uploadForm("/api/plc-records",selected.map(({blob,name})=>({blob,name})),{...draft,pageNumbers:selected.map(file=>file.pageNumber).join(",")});
  const data=await response.json() as {record?:RecordCard;error?:string;warning?:string};
  if(!response.ok||!data.record)throw Error(data.error||uploadErrorMessage(response.status));
  setRows(old=>[data.record!,...old]);setNotice(data.warning||`${data.record.pageCount} PLC page${data.record.pageCount===1?"":"s"} saved. Production was not changed.`);
  setOpenId(data.record.id);setReady([null,null,null,null,null]);setDraft(old=>({...blankPLCWeightDraft,code:old.code}));setShowCapture(false);previews.current.forEach(URL.revokeObjectURL);previews.current=[];
 }catch(e){setError(e instanceof Error?e.message:"Unable to save PLC photos.")}finally{setBusy(false)}}
 async function makeShare(id:string){setBusy(true);setError("");try{const response=await fetch("/api/plc-records/share",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})}),data=await response.json() as {url?:string;expiresAt?:string;error?:string};if(!response.ok||!data.url||!data.expiresAt)throw Error(data.error||"Unable to create share link.");setShare({id,url:data.url,expiresAt:data.expiresAt});setRows(old=>old.map(r=>r.id===id?{...r,sharedUntil:data.expiresAt!}:r));setNotice("A private 7-day viewing link is ready. Choose WhatsApp to send it.")}catch(e){setError(e instanceof Error?e.message:"Unable to create share link.")}finally{setBusy(false)}}
 async function revoke(id:string){setBusy(true);setError("");try{const response=await fetch("/api/plc-records/share",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});if(!response.ok){const d=await response.json() as {error?:string};throw Error(d.error||"Unable to stop sharing.")}setShare(null);setRows(old=>old.map(r=>r.id===id?{...r,sharedUntil:null}:r));setNotice("Viewing link stopped.")}catch(e){setError(e instanceof Error?e.message:"Unable to stop sharing.")}finally{setBusy(false)}}
 return <section className="plc-records" data-testid="plc-photo-records">
  <div className="panelHeading"><div><h3>PLC screen photos</h3><p>Five named camera pages and an optional weight record. No PLC registration.</p></div><button type="button" className="primary" data-testid="plc-new-record" onClick={()=>{setShowCapture(v=>!v);setError("")}}><Camera size={18}/>{showCapture?"Hide camera pages":"Take more photos"}</button></div>
  {error&&<p role="alert" className="warning" data-testid="plc-record-error">{error}</p>}{notice&&<p role="status" className="hint" data-testid="plc-record-notice">{notice}</p>}
  {showCapture&&<div className="distLine plc-capture" data-testid="plc-capture-form"><h4>PLC pages 1–5</h4><p className="hint">Tap a page to photograph its screen. You may save any one to five pages; Page 5 is optional. No PLC machine registration or production entry is required.</p>
   <div className="plc-page-grid">{Array.from({length:5},(_,i)=><div className="plc-page" key={i} data-testid={`plc-page-${i+1}`}><b data-testid={`plc-page-title-${i+1}`}>{plcPageLabel(i+1)}</b>{ready[i]&&<img src={ready[i]!.preview} alt={`Selected ${plcPageLabel(i+1)}`} data-testid={`plc-preview-${i+1}`}/>}<label className="secondary plc-camera"><Camera size={17}/>{ready[i]?"Retake / replace":"Take photo / choose image"}<input data-testid={`plc-page-input-${i+1}`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={e=>{void choosePage(i,e.target.files?.[0]);e.target.value=""}}/></label>{ready[i]&&<button type="button" className="smallButton" data-testid={`plc-remove-page-${i+1}`} onClick={()=>setReady(old=>old.map((x,j)=>j===i?null:x))}>Remove page</button>}</div>)}</div>
   <PLCWeightFields state={state} draft={draft} change={(key,value)=>setDraft(old=>({...old,[key]:value}))}/>
   <div className="distActions"><button type="button" className="primary" data-testid="plc-save-record" disabled={busy||!count||invalidRejected} onClick={()=>void save()}>{busy?"Saving photos…":`Save ${count} page${count===1?"":"s"}`}</button></div>
  </div>}
  <h4>Saved PLC photo records</h4>{loading?<p className="hint" role="status" data-testid="plc-loading-records">Loading PLC records…</p>:!rows.length&&<p className="hint" data-testid="plc-empty-records">No PLC photos saved yet.</p>}
  <div className="plc-record-list">{rows.map(row=><article className="distLine plc-record-card" key={row.id} data-testid={`plc-record-${row.id}`}><div className="panelHeading"><div><b>{row.code?`${row.code} · ${row.productName}`:"PLC screen photos"}</b><p>{row.machine?`${row.machine} · `:""}{row.pageCount} page{row.pageCount===1?"":"s"} · {when(row.createdAt)}</p></div><button type="button" className="secondary" data-testid={`plc-view-${row.id}`} onClick={()=>setOpenId(openId===row.id?"":row.id)}><ChevronDown size={17}/>{openId===row.id?"Hide":"View"} pages</button></div>
   <PLCWeightSummary metrics={row.metrics}/>{openId===row.id&&<div className="plc-saved-pages">{Array.from({length:row.pageCount},(_,i)=><figure key={i}><SavedPLCImage src={`/api/plc-records/${row.id}/photo/${i}`} alt={plcPageLabel(row.pageNumbers?.[i]||i+1)} testId={`plc-saved-page-${row.id}-${i}`}/><figcaption>{plcPageLabel(row.pageNumbers?.[i]||i+1)}</figcaption></figure>)}</div>}
   <div className="distActions"><button type="button" className="secondary" data-testid={`plc-share-${row.id}`} disabled={busy} onClick={()=>void makeShare(row.id)}><Share2 size={17}/>{row.sharedUntil?"New share link":"Share"}</button>{row.sharedUntil&&<button type="button" className="secondary" data-testid={`plc-stop-share-${row.id}`} disabled={busy} onClick={()=>void revoke(row.id)}><ShieldX size={17}/>Stop sharing</button>}</div>
   {share?.id===row.id&&<div className="hint plc-share-box" data-testid={`plc-share-box-${row.id}`}><p>Only people with this link can view these pages and recorded weights. Link expires {when(share.expiresAt)}.</p><a className="primary" data-testid={`plc-whatsapp-${row.id}`} href={whatsappLink(`SP HOMES PLC photos · ${row.pageCount} page${row.pageCount===1?"":"s"}${row.code?` · ${row.code}`:""}${row.metrics?.rejectedPcs!==null&&row.metrics?.rejectedPcs!==undefined?` · Rejected ${row.metrics.rejectedPcs} PCS (${row.metrics.rejectedWeightG===null||row.metrics.rejectedWeightG===undefined?"—":rejectedWeightDisplay(row.metrics.rejectedWeightG)})`:""} · ${when(row.createdAt)}\n${share.url}`)} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a><button type="button" className="secondary" data-testid={`plc-copy-link-${row.id}`} onClick={()=>navigator.clipboard.writeText(share.url).then(()=>setNotice("Viewing link copied.")).catch(()=>setError("Copy is unavailable on this device."))}><Copy size={17}/>Copy link</button></div>}
  </article>)}</div>
 </section>;
}