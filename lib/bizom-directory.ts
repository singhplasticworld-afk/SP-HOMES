// Stable source identities, independent of SP HOMES login account IDs.
import type {Dist,Employee,Shop} from "./company-sales";
export const bizomDistId=(id:string)=>"bizom-dist:"+id;
export const isBizomDist=(id:string)=>id.startsWith("bizom-dist:");
export type Mapping={kind:string;source_id:string;target_id:string;updated_at:number};
export type SourceOutlet={outletId:string;distributorId:string;distributor:string;distributorCode:string;name:string;phone:string;city:string;address:string;area:string;beat:string;beatId:string;salesman:string;salesmanId:string;created:string;lat:string;lon:string;status:string;approved:string};
export type SourceGroup={id:string;code:string;name:string;count:number;beats:{id:string;name:string;count:number}[];salesmen:{name:string;count:number}[]};
export function sourceGroups(rows:SourceOutlet[]):SourceGroup[]{
 const groups=new Map<string,SourceGroup>();
 for(const s of rows){if(!s.distributorId||!s.outletId||s.status!=="Active"||s.approved!=="Yes")continue;
  let g=groups.get(s.distributorId);if(!g){g={id:s.distributorId,code:s.distributorCode,name:s.distributor,count:0,beats:[],salesmen:[]};groups.set(g.id,g)}
  g.count++;const b=g.beats.find(x=>x.id===s.beatId&&x.name===s.beat);if(b)b.count++;else g.beats.push({id:s.beatId,name:s.beat,count:1});
  const e=g.salesmen.find(x=>x.name===s.salesman);if(e)e.count++;else g.salesmen.push({name:s.salesman,count:1});
 }
 return [...groups.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.name.localeCompare(b.name));
}
export function projectOutlet(s:SourceOutlet):Shop|null{
 if(!s.distributorId||!s.outletId||s.status!=="Active"||s.approved!=="Yes")return null;
 const date=/^\d{4}-\d{2}-\d{2}$/.test(s.created)&&Number.isFinite(Date.parse(s.created))?s.created:"",lat=Number(s.lat),lon=Number(s.lon),valid=!!s.lat&&!!s.lon&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat!==0||lon!==0);
 // No GPS accuracy is claimed for imported coordinates; this field is used only as a stored map pin.
 return {id:"bizom:"+s.outletId,date,at:date?Date.parse(date):0,kind:"retailer",distributorId:bizomDistId(s.distributorId),name:s.name,phone:s.phone,city:s.city||s.area,address:s.address,source:"Bizom",sourceOutletId:s.outletId,beat:s.beat,beatId:s.beatId,...(valid?{gps:{lat,lon,accuracy:0}}:{})};
}
export function effectiveEmployee(e:Employee,maps:Mapping[],groups:SourceGroup[]):Employee{
 const known=new Set(groups.map(g=>g.id));return {...e,assignments:[...new Set([...e.assignments,...maps.filter(m=>m.kind==="employee"&&m.target_id===e.id&&known.has(m.source_id)).map(m=>bizomDistId(m.source_id))])]};
}
export function directoryDistributor(g:SourceGroup,maps:Mapping[],accounts:Dist[]):Dist{
 const linked=maps.find(m=>m.kind==="distributor"&&m.source_id===g.id)?.target_id;
 return {id:bizomDistId(g.id),firm:g.name+" ("+g.code+")",city:"",status:"active",source:"Bizom",linked:!!linked&&accounts.some(d=>d.id===linked&&d.status==="active")};
}
export function distributorAliases(account:string,maps:Mapping[],groups:SourceGroup[]){
 const known=new Set(groups.map(g=>g.id));return maps.filter(m=>m.kind==="distributor"&&m.target_id===account&&known.has(m.source_id)).map(m=>bizomDistId(m.source_id));
}
export function mappedSKU(code:string,products:{code:string;dealerRate?:number}[],maps:Mapping[]){
 const exact=products.find(p=>p.code===code);const target=exact??products.find(p=>p.code===maps.find(m=>m.kind==="item"&&m.source_id===code)?.target_id);return target??null;
}
