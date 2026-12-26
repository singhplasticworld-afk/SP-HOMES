// Client-only XLSX reader for the prepared template. No workbook code or external links are executed.
const fileLimit=8*1024*1024,xmlLimit=12*1024*1024;
type Entry={method:number;size:number;packed:number;offset:number};
function zipEntries(buf:ArrayBuffer){
 const v=new DataView(buf),bytes=new Uint8Array(buf),entries=new Map<string,Entry>();
 if(v.byteLength>fileLimit||v.byteLength<22)throw Error("Choose an .xlsx file under 8 MB.");
 let end=v.byteLength-22;while(end>=Math.max(0,v.byteLength-65557)&&v.getUint32(end,true)!==0x06054b50)end--;
 if(end<0||v.getUint32(end,true)!==0x06054b50)throw Error("Invalid XLSX file.");
 const count=v.getUint16(end+10,true);let pos=v.getUint32(end+16,true);if(count>2000)throw Error("Workbook contains too many ZIP entries.");
 for(let i=0;i<count;i++){
  if(pos+46>v.byteLength||v.getUint32(pos,true)!==0x02014b50)throw Error("Invalid XLSX directory.");
  const method=v.getUint16(pos+10,true),packed=v.getUint32(pos+20,true),size=v.getUint32(pos+24,true),len=v.getUint16(pos+28,true),extra=v.getUint16(pos+30,true),comment=v.getUint16(pos+32,true),offset=v.getUint32(pos+42,true);
  if(pos+46+len+extra+comment>v.byteLength)throw Error("Invalid ZIP entry.");
  const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+len));entries.set(name,{method,packed,size,offset});pos+=46+len+extra+comment;
 }
 return async(name:string,optional=false)=>{
  const e=entries.get(name);if(!e){if(optional)return "";throw Error("Workbook is missing "+name);}
  if(e.size>xmlLimit||e.packed>fileLimit||e.offset+30>v.byteLength||v.getUint32(e.offset,true)!==0x04034b50)throw Error("Workbook entry is too large or invalid.");
  const start=e.offset+30+v.getUint16(e.offset+26,true)+v.getUint16(e.offset+28,true);
  if(start+e.packed>v.byteLength)throw Error("Invalid workbook entry.");
  const body=bytes.slice(start,start+e.packed);
  if(e.method===0){if(body.length>xmlLimit)throw Error("Workbook entry too large.");return new TextDecoder().decode(body)}
  if(e.method!==8||typeof DecompressionStream==="undefined")throw Error("This browser cannot open the workbook. Save Debtor Master as CSV or paste from Excel.");
  const reader=new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),decoder=new TextDecoder();let length=0,xml="";
  try{while(true){const r=await reader.read();if(r.done)break;length+=r.value.length;if(length>xmlLimit)throw Error("Workbook entry is too large.");xml+=decoder.decode(r.value,{stream:true})}return xml+decoder.decode()}finally{await reader.cancel().catch(()=>{})}
 };
}
const elements=(n:Document|Element,tag:string)=>Array.from(n.getElementsByTagNameNS("*",tag));
function parseXML(s:string){if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error("Unsupported XML declaration in workbook.");const x=new DOMParser().parseFromString(s,"application/xml");if(elements(x,"parsererror").length)throw Error("Invalid workbook XML.");return x}
const textOf=(e:Element)=>elements(e,"t").map(n=>n.textContent||"").join("");
export async function xlsxGrid(file:File):Promise<string[][]>{
 if(file.size>fileLimit)throw Error("Choose an .xlsx file under 8 MB.");
 const read=zipEntries(await file.arrayBuffer()),workbook=parseXML(await read("xl/workbook.xml")),sheets=elements(workbook,"sheet"),sheet=sheets.find(s=>s.getAttribute("name")==="Debtor Master")||sheets[0];
 if(!sheet)throw Error("No worksheet found.");
 const rid=sheet.getAttribute("r:id")||sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
 const rel=elements(parseXML(await read("xl/_rels/workbook.xml.rels")),"Relationship").find(r=>r.getAttribute("Id")===rid);
 const raw=rel?.getAttribute("Target")||"",target=raw.startsWith("/")?raw.substring(1):"xl/"+raw;
 if(rel?.getAttribute("TargetMode")==="External"||!/^xl\/worksheets\/[a-zA-Z0-9_.-]+\.xml$/.test(target))throw Error("Unsupported worksheet location.");
 const ss=await read("xl/sharedStrings.xml",true),shared=ss?elements(parseXML(ss),"si").map(textOf):[];
 const rows=elements(parseXML(await read(target)),"row");if(rows.length>5000)throw Error("Worksheet has too many rows. Use the prepared template.");
 return rows.map(r=>{
  const cells:string[]=[];
  for(const c of elements(r,"c")){
   const ref=c.getAttribute("r")||"",letters=ref.match(/^([A-Z]+)\d+$/)?.[1];if(!letters)continue;
   const col=[...letters].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;if(col<0||col>99)continue;
   const t=c.getAttribute("t"),value=elements(c,"v")[0]?.textContent||"";
   if(elements(c,"f").length)throw Error("Formula cells are not accepted. Paste values only into the template.");
   cells[col]=t==="s"?shared[Number(value)]||"":t==="inlineStr"?textOf(c):value;
  }return Array.from({length:cells.length},(_,i)=>cells[i]||"")
 });
}
