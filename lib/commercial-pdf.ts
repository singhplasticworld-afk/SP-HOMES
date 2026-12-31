import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage,type PDFImage} from "pdf-lib";
import {commercialTotals,type CommercialDocument,type CommercialLine,type WarehouseDocument} from "./commercial-documents";

const W=841.89,H=595.28,M=28,blue=rgb(.10,.23,.40),ink=rgb(.14,.18,.23),light=rgb(.93,.95,.97),line=rgb(.77,.81,.85),red=rgb(.65,.16,.15);
const money=(n:number)=>Math.abs(n/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=(n:number)=>n<0?"-"+money(n):money(n);
const date=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}):d;
const labels=(v:string)=>v.replace(/\s+/g," ").trim();
function words(value:number){
 const one=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"],tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
 const small=(n:number):string=>n<20?one[n]:n<100?`${tens[Math.floor(n/10)]}${n%10?"-"+one[n%10]:""}`:`${one[Math.floor(n/100)]} Hundred${n%100?" "+small(n%100):""}`;
 if(value===0)return "Zero";
 const parts:string[]=[];for(const [base,name] of [[10000000,"Crore"],[100000,"Lakh"],[1000,"Thousand"],[1,""]] as const){const n=Math.floor(value/base);if(n)parts.push(small(n)+(name?" "+name:""));value%=base;}
 return parts.join(" ");
}

class Painter{
 doc!:PDFDocument;normal!:PDFFont;bold!:PDFFont;page!:PDFPage;top=0;photos=new Map<string,PDFImage>();
 static async create(){const p=new Painter();p.doc=await PDFDocument.create();p.normal=await p.doc.embedFont(StandardFonts.Helvetica);p.bold=await p.doc.embedFont(StandardFonts.HelveticaBold);return p;}
 text(v:unknown,x:number,y:number,size=8,bold=false,max=0,color=ink){
  const font=bold?this.bold:this.normal;let s=labels(String(v??""));
  try{if(max&&font.widthOfTextAtSize(s,size)>max){while(s&&font.widthOfTextAtSize(s+"...",size)>max)s=s.slice(0,-1);s+="...";}this.page.drawText(s,{x,y:H-y-size,font,size,color});}
  catch{throw Error("A document field contains characters this PDF cannot render. Please use English text in the saved record.");}
 }
 wrap(v:string,width:number,size=8,bold=false){const font=bold?this.bold:this.normal,lines:string[]=[];for(const part of String(v||"").split(/\n/)){let current="";for(const word of part.split(/\s+/)){if(!word)continue;const next=current?current+" "+word:word;if(font.widthOfTextAtSize(next,size)<=width){current=next;continue;}if(current)lines.push(current);current="";for(const char of word){if(current&&font.widthOfTextAtSize(current+char,size)>width){lines.push(current);current="";}current+=char;}}lines.push(current);}return lines.filter(Boolean);}
 box(x:number,y:number,w:number,h:number,fill=light){this.page.drawRectangle({x,y:H-y-h,width:w,height:h,color:fill,borderColor:line,borderWidth:.5});}
 rule(y:number,x=M,w=W-M*2){this.page.drawLine({start:{x,y:H-y},end:{x:x+w,y:H-y},thickness:.6,color:line});}
 newPage(title:string,reference:string,index:number,v2=false){this.page=this.doc.addPage([W,H]);this.box(M,25,W-2*M,38,rgb(.97,.98,.99));this.text(v2?"SP HOMES®":"SP HOMES",M+10,30,17,true,200,blue);this.text(title,345,29,17,true,285,blue);this.text(v2?"MFG BY : SACHIN PLASTIC":"SACHIN PLASTICS",M+11,53,8,true);if(v2)this.text("DECORATE HOMES WITH DURABILITY",M+131,54,6.3,false,225,blue);this.text(reference,W-M-187,53,8,true,180);if(index>0)this.text("CONTINUED / "+reference,M,73,8,true,420,blue);}
 async save(warehouse=false){const pages=this.doc.getPages();pages.forEach((p,i)=>{this.page=p;this.rule(H-25);this.text(warehouse?"WAREHOUSE COPY / NO FINANCIAL DETAILS":"COMMERCIAL COPY / NOT A TAX INVOICE",M,H-22,7,true,300,red);this.text(`Page ${i+1} of ${pages.length}`,W-M-68,H-22,7,false,68);});return this.doc.save();}
}

const widths=[26,182,57,52,38,48,67,30,42,42,94,108],cleanWidths=[26,244,70,64,50,60,88,40,144];
const headings=["Sr.\nNo.","Description of goods\nBatch / colour","Part no.\nSKU","HSN","Alt.\nBDL","Qty.\nPCS","Basic\nrate","Per","Disc. 1\n%","Disc. 2\n%","Side disc.\namount","Amount\nbefore QD"];
const cleanHeadings=["Sr.\nNo.","Description of goods\nBatch / colour","Part no.\nSKU","HSN","Alt.\nBDL","Qty.\nPCS","Basic\nrate","Per","Taxable\namount"];
const v2Widths=[24,174,47,34,36,44,54,27,33,33,33,68,69,35,75];
const v2Headings=["Sr.\nNo.","Description of Goods / Photo\nBatch / Colour","Part No.\nSKU","HSN","Alt.\nBDL","Qty.\nPCS","Basic\nRate","Per","DD\n%","SID\n%","SKU\n%","Discount\nAmount","Net Rate\n/ PCS","QD\n%","Amount\nAfter QD"];
function tableHead(p:Painter,y:number,clean=false,v2=false){let x=M;const columns=v2?v2Widths:clean?cleanWidths:widths,titles=v2?v2Headings:clean?cleanHeadings:headings;p.box(M,y,W-M*2,30);for(let i=0;i<columns.length;i++){titles[i].split("\n").forEach((text,j)=>p.text(text,x+3,y+5+j*11,i===1?7.2:v2?6.1:6.7,true,columns[i]-6,blue));x+=columns[i]}p.rule(y+30);return y+30;}
function tableRow(p:Painter,l:CommercialLine,i:number,y:number,clean=false,v2=false){
 const columns=v2?v2Widths:clean?cleanWidths:widths,detail=[l.name,`Batch: ${l.color}${l.rack?" / Rack "+l.rack:""}`,`${l.pack} PCS / BDL${!clean&&!v2&&l.qdPaise?" / QD "+l.qdPercent+"%":""}`];
 const photo=v2?p.photos.get(l.code):null,name=p.wrap(detail[0],columns[1]-(photo?45:10),7.5),height=Math.max(photo?43:33,10+name.length*9+13);
 if(i%2===0)p.box(M,y,W-M*2,height,rgb(.985,.99,1));
 let x=M;p.text(i+1,x+3,y+8,7.5);x+=columns[0];
 if(photo){const ratio=Math.min(34/photo.width,34/photo.height);p.page.drawImage(photo,{x:x+3,y:H-y-5-photo.height*ratio,width:photo.width*ratio,height:photo.height*ratio});}
 const nameX=x+(photo?41:3),nameWidth=columns[1]-(photo?45:8);
 name.forEach((t,n)=>p.text(t,nameX,y+5+n*9,7.5,n===0,nameWidth));p.text(detail[1],nameX,y+6+name.length*9,6.5,false,nameWidth);p.text(detail[2],nameX,y+15+name.length*9,6.5,false,nameWidth);x+=columns[1];
 const cells=v2?[l.code,l.hsn||"—",String(l.pcs/l.pack),String(l.pcs),money(l.basicRatePaise),"PCS",l.discount1?l.discount1+"%":"—",l.discount2?l.discount2+"%":"—",l.deadStockPercent?l.deadStockPercent+"%":"—",money(l.side1Paise+l.side2Paise+l.deadStockPaise),money(Math.round(l.beforeQdPaise/l.pcs)),l.qdPercent?l.qdPercent+"%":"—",money(l.beforeQdPaise-l.qdPaise)]:clean?[l.code,l.hsn||"—",String(l.pcs/l.pack),String(l.pcs),money(l.basicRatePaise),"PCS",money(l.basicPaise)]:[l.code,l.hsn||"—",String(l.pcs/l.pack),String(l.pcs),money(l.basicRatePaise),"PCS",l.discount1?l.discount1+"%":"—",l.discount2?l.discount2+"%":"—",money(l.side1Paise+l.side2Paise+l.deadStockPaise),money(l.beforeQdPaise)];
 cells.forEach((c,j)=>{p.text(c,x+3,y+8,7.4,j===0,columns[j+2]-6);x+=columns[j+2];});p.rule(y+height);return y+height;
}
function meta(p:Painter,d:CommercialDocument){
 p.text("R.S. 208/4, Opp. Reliance Petrol Pump",M+2,79,7.5);p.text("Halol-Kalol Road, Madhvas, Kalol, Gujarat",M+2,90,7.5);
 p.text("sphomes.sachin@gmail.com | www.sphomes.in",M+2,102,7.5);
 p.text("BUYER / BILL TO & SHIP TO",M+2,126,9,true,370,blue);p.text(d.party,M+2,143,11,true,370);
 const address=p.wrap(d.address||d.city||"Address not recorded",383,7.5).slice(0,2);address.forEach((s,i)=>p.text(s,M+2,158+i*11,7.5));
 if(d.gstin)p.text("GSTIN: "+d.gstin,M+2,179,7.5,false,370);
 const x=440;const detail=d.kind==="order"?[["Sales order no.",d.reference],["Order date",date(d.date)],["Price basis","Basic rate / PCS"],["Currency","INR"]]:[["Dispatch note no.",d.reference],["Dispatch date",date(d.date)],["Sales order ref.",d.orderRef],["Order date",date(d.orderDate)],["Vehicle no.",d.vehicle||"Not recorded"],["Delivery ref.",d.deliveryNote||"Not recorded"]];
 detail.forEach(([label,value],i)=>{const col=i%2,row=Math.floor(i/2),xx=x+col*195,yy=79+row*32;p.text(label,xx,yy,7,false,185);p.text(value,xx,yy+10,8.5,true,185);});
 p.rule(189);
}
function signatures(p:Painter,kind:"order"|"dispatch"|"warehouse"){
 const sy=H-50;p.rule(sy,M,218);p.rule(sy,311,218);p.rule(sy,594,218);
 p.text(kind==="warehouse"?"Picked by":"Prepared by",M+70,sy+7,8,true);
 p.text(kind==="warehouse"?"Loaded by":kind==="order"?"Buyer confirmation":"Received by",370,sy+7,8,true);
 p.text(kind==="warehouse"?"Checked by":"For Sachin Plastics",660,sy+7,8,true);
}
function summary(p:Painter,d:CommercialDocument,y:number){
 const t=commercialTotals(d.lines),leftX=M,rightX=440; p.text(d.clean?"ORDER SUMMARY":"DISCOUNT DETAILS",leftX,y+2,9,true,370,blue);
 if(d.v2){
  const left:[string,number][]=[["Gross Basic Value",t.original],["Less Distributor Discount",-t.side1],["Less Special Item Discount",-t.side2],["Less SKU Discount",-t.deadStock],["Quantity Discount (Already Applied)",-t.qd],["Total Amount After QD",t.beforeQd-t.qd]];
  const right:[string,number][]=d.kind==="dispatch"?[[`Less Freight Discount (FD ${d.fdPercent||0}%)`,-t.freight],["Taxable Value After FD",t.basic]]:[["Taxable Value",t.basic]];
  right.push(["GST",t.tax],["Round Off",t.roundOff]);
  left.forEach(([label,value],i)=>{p.text(label,leftX,y+20+i*17,7.8);p.text(signed(value),leftX+285,y+20+i*17,8,true,78)});
  right.forEach(([label,value],i)=>{p.text(label,rightX,y+20+i*17,7.8);p.text(signed(value),W-M-87,y+20+i*17,8,true,87)});
  p.rule(y+125);p.text("AMOUNT IN WORDS",M,y+133,8,true,150,blue);p.text(`INR ${words(t.rounded/100)} Only`,M+12,y+147,9,true,490);
  p.box(565,y+129,249,34,rgb(.94,.96,.98));p.text("GRAND TOTAL / INR",574,y+138,9,true,125,blue);p.text(money(t.rounded),702,y+134,14,true,103,red);
  const note=d.kind==="order"?d.remarks:d.partial?"Partial dispatch: values use actual shipped quantities and the saved order entitlement.":"";
  if(note){const lines=p.wrap(note,W-2*M-24,7.5),space=Math.max(0,Math.floor((H-62-(y+188))/10));p.text(d.kind==="order"?"ORDER REMARKS":"DELIVERY ACKNOWLEDGEMENT",M,y+169,8,true,280,blue);
   if(lines.length>space){p.text("See continued remarks on next page",M+12,y+182,7.5);signatures(p,d.kind);return lines;}
   lines.forEach((text,i)=>p.text(text,M+12,y+182+i*10,7.5));
  }
  signatures(p,d.kind);return [] as string[];
 }
 const left:[string,number][]=d.clean?[["Basic amount",t.basic]]:[["Gross basic value",t.original],["Less side discount 1",-t.side1],["Less side discount 2",-t.side2]];
 if(!d.clean&&t.deadStock)left.push(["Less extra colour discount",-t.deadStock]);
 const rates=[...new Set(d.lines.map(l=>l.gstRate))],gstRate=rates.length===1?rates[0]:null,buyerState=/^\d{2}/.exec(d.gstin)?.[0];
 const taxLabel=gstRate===null?"GST A/c (saved rates)":buyerState&&buyerState!=="24"?`IGST A/c (${gstRate}%)`:buyerState==="24"?`CGST + SGST (${gstRate}%)`:`GST A/c (${gstRate}%)`;
 const right:[string,number][]=[];if(!d.clean&&t.qd)right.push(["Less: QD DISCOUNT",-t.qd]);if(!d.clean&&t.freight)right.push(["Less: FREIGHT DISCOUNT",-t.freight]);if(!d.clean&&t.cash)right.push(["Less: CASH DISCOUNT",-t.cash]);right.push(["Taxable value",t.basic],[taxLabel,t.tax],["Round off",t.roundOff]);
 left.forEach(([label,value],i)=>{p.text(label,leftX,y+21+i*17,8);p.text(signed(value),leftX+288,y+21+i*17,8,true,78);});
 right.forEach(([label,value],i)=>{p.text(label,rightX,y+4+i*17,8);p.text(signed(value),W-M-87,y+4+i*17,8,true,87);});
 p.rule(y+113);p.text("AMOUNT IN WORDS",M,y+121,8.5,true,150,blue);
 p.text(`INR ${words(t.rounded/100)} Only`,M+12,y+137,9,true,492);
 p.box(565,y+119,249,34,rgb(.94,.96,.98));p.text("GRAND TOTAL / INR",574,y+128,9,true,125,blue);p.text(money(t.rounded),702,y+124,14,true,103,red);
 const note=d.kind==="order"?d.remarks:d.partial?d.clean?"Partial dispatch: quantities and values allocated from the saved order.":"Partial dispatch: amounts allocated from the saved order. Confirm eligibility before invoicing.":"Received goods subject to remarks recorded below.";
 if(note){const label=d.kind==="order"?"ORDER REMARKS":"DELIVERY ACKNOWLEDGEMENT",lines=p.wrap(note,W-2*M-24,7.5),space=Math.max(0,Math.floor((H-62-(y+176))/10));p.text(label,M,y+162,8,true,205,blue);
  if(lines.length>space){p.text("See continued remarks on next page",M+12,y+176,7.5);return lines;}
  lines.forEach((s,i)=>p.text(s,M+12,y+176+i*10,7.5));
 }
 signatures(p,d.kind);return [] as string[];
}

export async function commercialPDF(d:CommercialDocument,photos:Record<string,Uint8Array>={}){
 if(!d.lines.length||d.lines.length>100)throw Error("Commercial PDF supports 1–100 saved lines.");
 if(d.clean&&d.lines.some(l=>l.side1Paise||l.side2Paise||l.deadStockPaise||l.qdPaise||l.freightPaise||l.cashPaise))throw Error("Saved new-order prices contain retired discounts and need review.");
 const p=await Painter.create(),title=d.kind==="order"?"SALES ORDER":"DISPATCH NOTE",columns=d.v2?v2Widths:d.clean?cleanWidths:widths;
 if(d.v2)for(const [code,bytes] of Object.entries(photos)){try{const image=bytes[0]===0x89&&bytes[1]===0x50?await p.doc.embedPng(bytes):await p.doc.embedJpg(bytes);p.photos.set(code,image)}catch{/* Unsupported images do not change financial output. */}}
 p.newPage(title,d.reference,0,d.v2);meta(p,d);let y=tableHead(p,190,d.clean,d.v2),page=0;
 for(const [i,l] of d.lines.entries()){
  const estimated=Math.max(d.v2&&p.photos.has(l.code)?43:33,23+p.wrap(l.name,columns[1]-(d.v2&&p.photos.has(l.code)?45:10),7.5).length*9);
  if(y+estimated>H-45){p.newPage(title,d.reference,++page,d.v2);y=tableHead(p,92,d.clean,d.v2);}
  y=tableRow(p,l,i,y,d.clean,d.v2);
 }
 const t=commercialTotals(d.lines);
 if(y>H-275){p.newPage(title,d.reference,++page,d.v2);y=tableHead(p,92,d.clean,d.v2);}
 p.box(M,y,W-2*M,19);p.text("SUBTOTAL",M+68,y+5,8,true);p.text(String(t.bundles),M+columns.slice(0,4).reduce((a,b)=>a+b,0)+3,y+5,8);p.text(String(t.pcs),M+columns.slice(0,5).reduce((a,b)=>a+b,0)+3,y+5,8);if(d.v2)p.text(money(t.side1+t.side2+t.deadStock),M+v2Widths.slice(0,11).reduce((a,b)=>a+b,0)+3,y+5,8);else if(!d.clean)p.text(money(t.side1+t.side2+t.deadStock),M+widths.slice(0,10).reduce((a,b)=>a+b,0)+3,y+5,8);p.text(money(d.v2?t.beforeQd-t.qd:d.clean?t.basic:t.beforeQd),M+columns.slice(0,-1).reduce((a,b)=>a+b,0)+3,y+5,8,true);y+=23;
 const overflow=summary(p,d,y);if(overflow.length){p.newPage(title,d.reference,++page,d.v2);let top=96;p.text("ORDER REMARKS / DELIVERY ACKNOWLEDGEMENT",M,top,10,true,480,blue);top+=23;for(const text of overflow){if(top>H-91){p.newPage(title,d.reference,++page,d.v2);top=96;p.text("REMARKS CONTINUED",M,top,10,true,480,blue);top+=23;}p.text(text,M+8,top,8);top+=12;}signatures(p,d.kind);}
 return p.save();
}

export async function warehousePDF(d:WarehouseDocument){
 if(!d.lines.length)throw Error("No dispatched items were found.");const p=await Painter.create();p.newPage("WAREHOUSE DISPATCH NOTE",d.reference,0);
 p.text("Dispatch note: "+d.reference,M,84,9,true);p.text("Date: "+date(d.date),330,84,9);p.text("Order: "+d.orderRef,555,84,9);
 p.text("Party: "+d.party,M,104,9,true,350);p.text("Vehicle: "+(d.vehicle||"Not recorded"),430,104,9,false,380);
 const wh=[26,225,76,112,91,66,72,118],names=["Sr.","Product / Item","SKU","Batch / colour","Rack","BDL","PCS","PCS / BDL"];
 const head=(y:number)=>{p.box(M,y,W-2*M,26);let x=M;names.forEach((name,i)=>{p.text(name,x+4,y+8,8,true,wh[i]-8,blue);x+=wh[i]});return y+26;};let y=head(129),index=0;
 for(const r of d.lines){if(y+27>H-97){p.newPage("WAREHOUSE DISPATCH NOTE",d.reference,++index);y=head(94);}p.box(M,y,W-2*M,27,rgb(.985,.99,1));let x=M;[String(d.lines.indexOf(r)+1),r.name,r.code,r.color,r.rack||"—",String(r.pcs/r.pack),String(r.pcs),String(r.pack)].forEach((cell,i)=>{p.text(cell,x+4,y+8,8,i===2,wh[i]-8);x+=wh[i];});y+=27;}
 if(y+118>H-35){p.newPage("WAREHOUSE DISPATCH NOTE",d.reference,++index);y=head(94);}
 const pcs=d.lines.reduce((n,r)=>n+r.pcs,0),bdl=d.lines.reduce((n,r)=>n+r.pcs/r.pack,0);
 p.text(`TOTAL TO LOAD: ${bdl} BDL / ${pcs} PCS`,M,y+13,10,true,490,blue);
 p.text("Picking quantity: __________ PCS     Loaded quantity: "+pcs+" PCS",M,y+37,8.5);
 p.text("Verify colour, rack and bundle count before loading.",M,y+60,8,false,W-2*M);
 signatures(p,"warehouse");
 return p.save(true);
}