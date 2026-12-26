import {CATALOGUE_ORANGE,CATALOGUE_FIROZA_GREEN,CATALOGUE_ICE_GREEN,CATALOGUE_BABY_BLUE,CATALOGUE_DARK_BLUE,catalogueHexes,normaliseShade} from "./catalogue-colours";
const palette:Record<string,string>={blue:"#2976c8",orange:CATALOGUE_ORANGE,green:CATALOGUE_FIROZA_GREEN,"firoza green":CATALOGUE_FIROZA_GREEN,"ice green":CATALOGUE_ICE_GREEN,"baby blue":CATALOGUE_BABY_BLUE,"dark blue":CATALOGUE_DARK_BLUE,pink:"#e36b9f",silver:"#a4adb8","marble b":"#7c9db6",black:"#20242c",white:"#e9edf2",red:"#d64b49",yellow:"#e6bd23",purple:"#8e63b8",brown:"#8c5b3f",grey:"#89929b",gray:"#89929b",navy:"#233e70",teal:"#238f90",cream:"#f3e2bf",beige:"#cfb898",violet:"#7955ae",maroon:"#822941"};
export function colourHex(colour:string):string|undefined{
 const name=normaliseShade(colour);
 if(palette[name])return palette[name];
 if(name.startsWith("dark "))return colourHex(name.slice(5))&&shade(colourHex(name.slice(5))!,0.65);
 if(name.startsWith("light "))return colourHex(name.slice(6))&&shade(colourHex(name.slice(6))!,1.28);
 if(/^royal blue$/.test(name))return "#2558b9";
 if(/^sky blue$/.test(name))return "#79bce6";
 if(/^blood red$/.test(name))return "#b91e32";
 return undefined;
}
function shade(hex:string,scale:number){return "#"+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*scale)).toString(16).padStart(2,"0")).join("");}
export function colourSwatch(colour:string){return /mixed/i.test(colour)?`conic-gradient(#2976c8 0 33%,${CATALOGUE_ORANGE} 33% 66%,${CATALOGUE_FIROZA_GREEN} 66%)`:colourHex(colour)||"#b8c2ce";}
// Approximate colour simulation. Preserve near-white backgrounds, highlights and
// black openings/lettering; retain surface shading rather than a flat overlay.
export function recolourPixels(data:Uint8ClampedArray,hex:string){
 const target=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 let coloured=0,foreground=0;
 const catalogueMatch=catalogueHexes.includes(hex);
 const histogram=new Uint32Array(256);let samples=0;
 for(let i=0;i<data.length;i+=4){const hi=Math.max(data[i],data[i+1],data[i+2]),lo=Math.min(data[i],data[i+1],data[i+2]);if(data[i+3]>100&&hi<246&&hi>25){foreground++;if(hi-lo>22&&(hi-lo)/hi>.16)coloured++;}if(catalogueMatch&&data[i+3]>100&&hi>45&&hi-lo>35&&(hi-lo)/hi>.23){histogram[hi]++;samples++;}}
 const neutralSource=coloured<foreground*.12;
 // Match the reference midtone regardless of whether the source image is light
 // orange, blue or dark pink. Keep its relative shading and glossy highlights.
 let midpoint=220;
 if(catalogueMatch&&samples>0){let sum=0;for(let i=0;i<256;i++){sum+=histogram[i];if(sum>=samples/2){midpoint=Math.max(90,i);break;}}}
 for(let i=0;i<data.length;i+=4){
  if(!data[i+3])continue;
  const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;
  if(hi<23||lo>239)continue;
  const chromaWeight=Math.min(1,Math.max(0,(delta-12)/28))*Math.min(1,Math.max(0,(delta/hi-.09)/.15));
  const neutralWeight=neutralSource?Math.min(1,(239-hi)/48)*Math.min(1,(hi-23)/35):0;
  const weight=Math.max(chromaWeight,neutralWeight);
  if(weight<=0)continue;
  const luminance=.299*r+.587*g+.114*b;
  const light=Math.pow(Math.min(1.12,hi/midpoint),.85);
  const highlight=Math.max(0,(lo-120)/135)*.55;
  const darken=hi<80?Math.max(.38,luminance/80):1;
  for(let j=0;j<3;j++){const tinted=Math.min(255,(target[j]*light*darken)*(1-highlight)+255*highlight);data[i+j]=Math.round(data[i+j]*(1-weight)+tinted*weight);}
 }
 return data;
}
