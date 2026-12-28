import {getProductPhoto,PhotoError,photoErrorResponse} from "../../../../lib/product-photo-storage";
import {plcPages,plcMetrics,plcKind,plcStandard,sharedPLCRecord} from "../../../../lib/plc-photo-records";
import {plcPageLabel} from "../../../../lib/plc-page-labels";
import {rejectedWeightDisplay} from "../../../../lib/plc-weight-format";

const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"})[c]||c);
const viewerHeaders={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};

export async function GET(req:Request,{params}:{params:Promise<{token:string}>}){
 try{
  const {token}=await params,row=await sharedPLCRecord(token);
  if(!row)throw new PhotoError(404,"This PLC link is unavailable or has expired.");
  const pages=plcPages(row),url=new URL(req.url),page=url.searchParams.get("page");
  if(page!==null){
   const index=Number(page);
   if(!/^\d+$/.test(page)||!Number.isSafeInteger(index)||index>=pages.length)throw new PhotoError(404,"PLC page not found.");
   const image=await getProductPhoto(pages[index].path);
   return new Response(image.body,{headers:{...viewerHeaders,"Content-Type":pages[index].contentType,"Content-Disposition":"inline","Content-Security-Policy":"default-src 'none'; sandbox"}});
  }
  const kind=plcKind(row),heading=kind==="standard"?"Photo Process Standard":"PLC photos";
  const title=esc(row.code?row.code+" · "+row.product_name:"PLC screen photos"),machine=esc(row.machine),mould=esc(row.mould),date=esc(new Date(row.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}));
  const photos=pages.map((photo,index)=>{const label=esc(plcPageLabel(photo.pageNumber||index+1));return `<figure><img alt="${label}" src="?page=${index}" loading="lazy"><figcaption>${label}</figcaption></figure>`}).join("");
  const metrics=plcMetrics(row),weightRows=metrics?[["Product weight",metrics.productWeightG,"g/PCS"],["Std weight",metrics.stdWeightG,"g/PCS"],["Rejected PCS",metrics.rejectedPcs,"PCS"],["Rejected weight",metrics.rejectedWeightG,"g"],["Total runner weight",metrics.runnerWeightKg,"kg"],["Total lumps generated",metrics.lumpsWeightKg,"kg"]] as const:[];
  const standard=plcStandard(row);
  const standardRows=standard?[["Product weight",standard.productWeightG,"g/PCS"],["Runner weight",standard.runnerWeightG,"g/cycle"],["Cycle time",standard.cycleSec,"seconds"]] as const:[];
  const summary=kind==="standard"?`<section><h2>Standard measurements</h2><dl>${standardRows.map(([label,value,unit])=>`<div><dt>${esc(label)}</dt><dd>${esc(String(value))} ${esc(unit)}</dd></div>`).join("")}</dl></section>`:weightRows.length?`<section><h2>Recorded weights</h2><dl>${weightRows.map(([label,value,unit])=>`<div><dt>${esc(label)}</dt><dd>${value===null?"Not recorded":label==="Rejected weight"?esc(rejectedWeightDisplay(value)):esc(String(value))+" "+esc(unit)}</dd></div>`).join("")}</dl></section>`:"";
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SP HOMES · ${heading}</title><style>body{font-family:system-ui,sans-serif;background:#f6f5f1;color:#222;margin:0;padding:24px}main{max-width:780px;margin:auto}header{border-bottom:4px solid #d4b147;padding-bottom:18px}h1{font-size:26px}p{line-height:1.5}figure{background:white;border:1px solid #e4dfd4;border-radius:12px;margin:20px 0;padding:12px}img{display:block;width:100%;height:auto;max-height:950px;object-fit:contain}figcaption{font-size:14px;margin-top:10px;color:#59554d;text-align:center}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}dl div{background:white;border:1px solid #e4dfd4;padding:10px;border-radius:8px}dt{color:#666;font-size:13px}dd{margin:4px 0;font-weight:700}</style></head><body><main><header><strong>SP HOMES · ${heading}</strong><h1>${title}</h1><p>${machine?"Machine: "+machine+(mould?" · Mould: "+mould:"")+"<br>":""}Uploaded: ${date}</p></header>${summary}${photos}<p>Photos of machine screens; not machine-control commands or automatically verified measurements.</p></main></body></html>`;
  return new Response(html,{headers:{...viewerHeaders,"Content-Type":"text/html; charset=utf-8"}});
 }catch(e){return photoErrorResponse(e)}
}