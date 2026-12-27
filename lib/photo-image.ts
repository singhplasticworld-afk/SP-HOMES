// Bounded structural checks, not a full image decoder. The browser also
// decodes and re-encodes every upload to a clean, resized JPEG.
type Dimensions={width:number;height:number};
const text=(b:Uint8Array,start:number)=>String.fromCharCode(...b.slice(start,start+4));
const within=(d:Dimensions|null)=>!!d&&d.width>0&&d.height>0&&d.width*d.height<=40000000;
function jpeg(b:Uint8Array,v:DataView):Dimensions|null{
 if(b.length<20||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return null;
 let at=2,frame:Dimensions|null=null;
 for(let count=0;count<256&&at<b.length-4;count++){
  if(b[at++]!==255)return null;while(b[at]===255)at++;
  const marker=b[at++];if(at+2>b.length)return null;
  const size=v.getUint16(at);if(size<2||at+size>b.length-2)return null;
  if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
   if(size<11||b[at+2]!==8||![1,3,4].includes(b[at+7])||size!==8+3*b[at+7])return null;
   frame={width:v.getUint16(at+5),height:v.getUint16(at+3)};
  }
  if(marker===218)return frame&&size>=6&&size===6+2*b[at+2]&&at+size<b.length-2?frame:null;
  at+=size;
 }
 return null;
}
function png(b:Uint8Array,v:DataView):Dimensions|null{
 if(b.length<45||![137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n)||v.getUint32(8)!==13||text(b,12)!=="IHDR")return null;
 const depths:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
 if(!depths[b[25]]?.includes(b[24])||b[26]!==0||b[27]!==0||b[28]>1)return null;
 let at=8,pixels=false;
 for(let count=0;count<10000&&at+12<=b.length;count++){
  const size=v.getUint32(at),kind=text(b,at+4),end=at+12+size;if(end>b.length)return null;
  if(kind==="IDAT"&&size>0)pixels=true;
  if(kind==="IEND")return pixels&&size===0&&end===b.length?{width:v.getUint32(16),height:v.getUint32(20)}:null;
  at=end;
 }
 return null;
}
function webp(b:Uint8Array,v:DataView):Dimensions|null{
 if(b.length<30||text(b,0)!=="RIFF"||text(b,8)!=="WEBP"||v.getUint32(4,true)!==b.length-8)return null;
 let at=12,frame:Dimensions|null=null;
 for(let count=0;count<10000&&at+8<=b.length;count++){
  const kind=text(b,at),size=v.getUint32(at+4,true),data=at+8,end=data+size;if(end>b.length)return null;
  if(kind==="VP8X"&&(size!==10||(b[data]&2)))return null;
  if(kind==="VP8L"){
   if(size<5||b[data]!==47)return null;const bits=v.getUint32(data+1,true);if(bits>>>29)return null;
   frame={width:(bits&16383)+1,height:((bits>>>14)&16383)+1};
  }
  if(kind==="VP8 "){
   if(size<10||(b[data]&1)||b[data+3]!==157||b[data+4]!==1||b[data+5]!==42)return null;
   frame={width:v.getUint16(data+6,true)&16383,height:v.getUint16(data+8,true)&16383};
  }
  at=end+(size%2);
 }
 return at===b.length?frame:null;
}
export function photoImageFormat(b:Uint8Array){
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const candidates=[{type:"image/jpeg",ext:"jpg",read:jpeg},{type:"image/png",ext:"png",read:png},{type:"image/webp",ext:"webp",read:webp}];
 for(const format of candidates){const dimensions=format.read(b,view);if(within(dimensions))return {type:format.type,ext:format.ext,...dimensions!};}
 return null;
}