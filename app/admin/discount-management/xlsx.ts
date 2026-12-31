"use client";
import {zipSync,unzipSync,strToU8,strFromU8} from "fflate";

const esc=(s:unknown)=>String(s??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
function col(i:number){let s="";for(let j=i+1;j>0;j=Math.floor((j-1)/26))s=String.fromCharCode(65+(j-1)%26)+s;return s}
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function sheet(rows:(string|number|boolean|null|undefined)[][]){const data=rows.map((r,i)=>`<row r="${i+1}">${r.map((v,j)=>typeof v==="number"&&Number.isFinite(v)?`<c r="${col(j)}${i+1}"><v>${v}</v></c>`:typeof v==="boolean"?`<c r="${col(j)}${i+1}" t="b"><v>${v?1:0}</v></c>`:`<c r="${col(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join("")}</row>`).join("");return xmlHeader+`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${data}</sheetData></worksheet>`}
export function workbookBytes(sheets:{name:string;rows:(string|number|boolean|null|undefined)[][]}[]){
 if(!sheets.length||sheets.length>20||sheets.some(s=>s.rows.length>10000))throw Error("Workbook size limit exceeded.");
 const workbook=xmlHeader+`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${esc(s.name.slice(0,31))}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`;
 const rels=xmlHeader+`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}</Relationships>`;
 const content=xmlHeader+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
 const files:Record<string,Uint8Array>={"[Content_Types].xml":strToU8(content),"_rels/.rels":strToU8(xmlHeader+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),"xl/workbook.xml":strToU8(workbook),"xl/_rels/workbook.xml.rels":strToU8(rels)};
 sheets.forEach((s,i)=>{files[`xl/worksheets/sheet${i+1}.xml`]=strToU8(sheet(s.rows))});return zipSync(files,{level:6});
}
export function downloadWorkbook(name:string,sheets:{name:string;rows:(string|number|boolean|null|undefined)[][]}[]){const bytes=workbookBytes(sheets),blob=new Blob([bytes as unknown as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name.endsWith(".xlsx")?name:name+".xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function readXml(zip:Record<string,Uint8Array>,name:string){const bytes=zip[name];if(!bytes)throw Error("Excel workbook is missing "+name);if(bytes.length>8_000_000)throw Error("Excel worksheet is too large.");const d=new DOMParser().parseFromString(strFromU8(bytes),"application/xml");if(d.getElementsByTagName("parsererror").length)throw Error("Excel workbook contains invalid XML.");return d}
const nodes=(el:Element|Document,tag:string)=>Array.from(el.getElementsByTagNameNS("*",tag));
function cellColumn(ref:string){const name=/^[A-Z]+/i.exec(ref)?.[0]?.toUpperCase()||"A";return [...name].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1}
function checkZipLimits(bytes:Uint8Array){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break}
 if(end<0)throw Error("Invalid Excel ZIP archive.");const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),offset=view.getUint32(end+16,true);
 if(count>100||size>bytes.length||offset+size>bytes.length)throw Error("Excel workbook has too many parts.");
 let at=offset,total=0;for(let i=0;i<count;i++){if(at+46>bytes.length||view.getUint32(at,true)!==0x02014b50)throw Error("Invalid Excel ZIP directory.");
  const inflated=view.getUint32(at+24,true),name=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true);
  if(inflated===0xffffffff||inflated>8_000_000||(total+=inflated)>12_000_000)throw Error("Excel workbook expands beyond the safe size limit.");at+=46+name+extra+comment;
 }
}
function dateStyles(zip:Record<string,Uint8Array>){if(!zip["xl/styles.xml"])return new Set<number>();const doc=readXml(zip,"xl/styles.xml"),custom=new Map(nodes(doc,"numFmt").map(x=>[x.getAttribute("numFmtId"),x.getAttribute("formatCode")||""])),formats=nodes(doc,"cellXfs")[0],result=new Set<number>();
 if(formats)Array.from(formats.children).forEach((xf,i)=>{const id=Number(xf.getAttribute("numFmtId")),format=custom.get(String(id))?.replace(/"[^"]*"/g,"")||"";if(id>=14&&id<=22||/[ymd]/i.test(format))result.add(i)});return result;
}
function excelDate(raw:string){const serial=Number(raw);if(!Number.isFinite(serial)||serial<1||serial>300000)return raw;return new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000).toISOString().slice(0,10)}
export async function readWorkbook(file:File,preferredSheet=""):Promise<string[][]>{
 if(file.size>2_000_000)throw Error("Choose an Excel workbook under 2 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer());checkZipLimits(bytes);const zip=unzipSync(bytes),workbook=readXml(zip,"xl/workbook.xml"),rels=readXml(zip,"xl/_rels/workbook.xml.rels");
 const sheets=nodes(workbook,"sheet"),chosen=sheets.find(s=>s.getAttribute("name")===preferredSheet)||sheets[0],id=chosen?.getAttribute("r:id");
 const target=nodes(rels,"Relationship").find(r=>r.getAttribute("Id")===id)?.getAttribute("Target")||"";
 const sheetName=target.startsWith("/xl/")?target.slice(1):"xl/"+target;
 if(!/^xl\/worksheets\/[^/]+\.xml$/.test(sheetName)||!zip[sheetName])throw Error("Excel workbook has no valid worksheet.");
 const shared=zip["xl/sharedStrings.xml"]?nodes(readXml(zip,"xl/sharedStrings.xml"),"si").map(si=>nodes(si,"t").map(t=>t.textContent||"").join("")):[];
 const doc=readXml(zip,sheetName),rows=nodes(doc,"row"),styles=dateStyles(zip);if(rows.length>10000)throw Error("Excel worksheet exceeds 10,000 rows.");
 return rows.map(row=>{const out:string[]=[];for(const c of nodes(row,"c")){if(nodes(c,"f").length)throw Error("Excel formulas are not imported. Paste values into the template.");const i=cellColumn(c.getAttribute("r")||"A1");if(i>=50)throw Error("Excel sheet exceeds 50 columns.");const raw=nodes(c,"v")[0]?.textContent||"",type=c.getAttribute("t");out[i]=type==="s"?shared[Number(raw)]||"":type==="inlineStr"?nodes(c,"t").map(t=>t.textContent||"").join(""):type==="b"?raw==="1"?"true":"false":styles.has(Number(c.getAttribute("s")))?excelDate(raw):raw;}return out.map(x=>x||"")}).filter(r=>r.some(Boolean));
}