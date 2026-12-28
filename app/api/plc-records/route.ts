import {sameOrigin,limit} from "../../../lib/distributor-auth";
import {photoImageFormat} from "../../../lib/photo-image";
import {PhotoError,PLC_PREFIX,PHOTO_OWNER,putPLCPhoto,photoErrorResponse} from "../../../lib/product-photo-storage";
import {plcActor,plcMetadata,plcRecordedMetrics,plcStandardValues,plcContentsJSON,plcRecords,savePLCRecord,updatePLCPages,discardEmptyPLCRecord,publicPLCRecord,type PLCStoredPage,type PLCRecordKind} from "../../../lib/plc-photo-records";

const maxPhoto=5*1024*1024,maxTotal=5*maxPhoto+128*1024;
async function boundedForm(req:Request){
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data"))throw new PhotoError(400,"Choose one to five PLC photos.");
 if(Number(req.headers.get("content-length"))>maxTotal)throw new PhotoError(413,"PLC photos must be 5 MB or smaller per page.");
 const reader=req.body?.getReader();if(!reader)throw new PhotoError(400,"Choose PLC photos.");
 const chunks:Uint8Array[]=[];let length=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxTotal){await reader.cancel();throw new PhotoError(413,"Up to five photos, 5 MB each.");}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(length);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length}
 try{return await new Request(req.url,{method:"POST",headers:req.headers,body:bytes}).formData()}catch{throw new PhotoError(400,"Could not read the photos. Please choose them again.")}
}
export async function GET(req:Request){
 try{
  const actor=await plcActor(req),kind=new URL(req.url).searchParams.get("kind")||"record";
  if(kind!=="record"&&kind!=="standard")throw new PhotoError(400,"Unknown PLC photo list.");
  if(kind==="standard"&&actor.role!=="Admin")throw new PhotoError(403,"Only Admin can open Process Standards.");
  return Response.json({records:await plcRecords(kind)},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return photoErrorResponse(e)}
}
export async function POST(req:Request){
 try{
  if(!sameOrigin(req))throw new PhotoError(403,"Invalid request origin.");
  const actor=await plcActor(req);
  if(!await limit("plc-photo-upload:"+(req.headers.get("cf-connecting-ip")||actor.name),30))throw new PhotoError(429,"Too many PLC uploads. Try again later.");
  const form=await boundedForm(req),kindRaw=form.get("kind"),kind:PLCRecordKind=kindRaw===null||kindRaw==="record"?"record":kindRaw==="standard"?"standard":(()=>{throw new PhotoError(400,"Unknown PLC photo type.")})();
  if(kind==="standard"&&actor.role!=="Admin")throw new PhotoError(403,"Only Admin can save Process Standards.");
  const code=String(form.get("code")||"").trim().toUpperCase(),mappingId=kind==="standard"?"":String(form.get("mappingId")||"").trim(),machineName=kind==="standard"?"":String(form.get("machineName")||"");
  if(kind==="standard"&&!code)throw new PhotoError(400,"Choose a product for this Process Standard.");
  const metadata=await plcMetadata(code,mappingId,machineName);
  const files=form.getAll("file");if(!files.length||files.length>5)throw new PhotoError(400,"Attach one to five PLC photos.");
  const pageNumbersRaw=form.get("pageNumbers");
  if(pageNumbersRaw!==null&&(typeof pageNumbersRaw!=="string"||!/^\d(?:,\d){0,4}$/.test(pageNumbersRaw)))throw new PhotoError(400,"Choose valid PLC page numbers.");
  const pageNumbers=pageNumbersRaw===null?files.map((_,i)=>i+1):pageNumbersRaw.split(",").map(Number);
  if(pageNumbers.length!==files.length||pageNumbers.some((n,i)=>!Number.isSafeInteger(n)||n<1||n>5||(i>0&&n<=pageNumbers[i-1])))throw new PhotoError(400,"PLC pages must be unique and in page order 1 to 5.");
  const validated: {bytes:Uint8Array;type:string;ext:string}[]=[];
  for(const file of files){
   if(!(file instanceof File)||!file.size||file.size>maxPhoto)throw new PhotoError(413,"Each PLC photo must be non-empty and under 5 MB.");
   const bytes=new Uint8Array(await file.arrayBuffer()),format=photoImageFormat(bytes);
   if(!format||format.type!==file.type)throw new PhotoError(415,"Use genuine JPG, PNG or WebP PLC photos.");
   validated.push({bytes,type:format.type,ext:format.ext});
  }
  const metrics=kind==="record"?await plcRecordedMetrics(form,code):null,standard=kind==="standard"?plcStandardValues(form):null;
  const id=crypto.randomUUID(),pages:PLCStoredPage[]=[];
  const row={id,owner_id:PHOTO_OWNER,code,product_name:metadata.productName,mapping_id:mappingId,machine:metadata.machine,mould:metadata.mould,created_at:new Date().toISOString(),created_by:actor.name,pages_json:"[]"};
  await savePLCRecord(row);
  try{
   for(const [i,file] of validated.entries()){
    const stored=await putPLCPhoto(`${PLC_PREFIX}${id}/${i+1}-${crypto.randomUUID()}.${file.ext}`,file.bytes,file.type);
    const next=[...pages,{path:stored.path,contentType:file.type,size:stored.size,pageNumber:pageNumbers[i]}];
    await updatePLCPages(id,next,metrics,kind,standard);pages.push(next[next.length-1]);
   }
  }catch(error){
   if(!pages.length){await discardEmptyPLCRecord(id);throw error}
   return Response.json({record:publicPLCRecord({...row,pages_json:plcContentsJSON(pages,metrics,kind,standard)}),warning:`Only ${pages.length} of ${validated.length} PLC pages were saved. The saved pages remain available; you can take the remaining pages as another record.`},{status:207,headers:{"Cache-Control":"no-store"}});
  }
  row.pages_json=plcContentsJSON(pages,metrics,kind,standard);
  return Response.json({record:publicPLCRecord(row)},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return photoErrorResponse(e)}
}