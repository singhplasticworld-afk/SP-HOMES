import {getProductPhoto,PhotoError,photoErrorResponse} from "../../../../lib/product-photo-storage";
import {plcPages,sharedPLCRecord} from "../../../../lib/plc-photo-records";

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
  const title=esc(row.code?row.code+" · "+row.product_name:"PLC screen photos"),machine=esc(row.machine),mould=esc(row.mould),date=esc(new Date(row.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}));
  const photos=pages.map((_,index)=>`<figure><img alt="PLC screen page ${index+1}" src="?page=${index}" loading="lazy"><figcaption>Page ${index+1} of ${pages.length}</figcaption></figure>`).join("");
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SP HOMES · PLC photos</title><style>body{font-family:system-ui,sans-serif;background:#f6f5f1;color:#222;margin:0;padding:24px}main{max-width:780px;margin:auto}header{border-bottom:4px solid #d4b147;padding-bottom:18px}h1{font-size:26px}p{line-height:1.5}figure{background:white;border:1px solid #e4dfd4;border-radius:12px;margin:20px 0;padding:12px}img{display:block;width:100%;height:auto;max-height:950px;object-fit:contain}figcaption{font-size:14px;margin-top:10px;color:#59554d;text-align:center}</style></head><body><main><header><strong>SP HOMES · PLC photos</strong><h1>${title}</h1><p>${machine?"Machine: "+machine+(mould?" · Mould: "+mould:"")+"<br>":""}Uploaded: ${date}</p></header>${photos}<p>Photos of machine screens; not machine-control commands or automatically verified measurements.</p></main></body></html>`;
  return new Response(html,{headers:{...viewerHeaders,"Content-Type":"text/html; charset=utf-8"}});
 }catch(e){return photoErrorResponse(e)}
}