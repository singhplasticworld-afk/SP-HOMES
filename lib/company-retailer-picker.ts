import type {Dist,Shop} from "./company-sales";

/** Keep the directory and today picker scoped to the same active distributors. */
export function assignedRetailers(shops:Shop[],distributors:Dist[]){
 const active=new Set(distributors.filter(d=>d.status==="active").map(d=>d.id));
 return shops.filter(s=>active.has(s.distributorId));
}
export function retailerMatches(s:Shop,query:string){
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const searchable=[s.name,s.city,s.phone,s.address,s.beat,s.sourceOutletId].join(" ").toLowerCase();
 return words.every(w=>searchable.includes(w));
}
export function retailerNextStep(hasDuty:boolean,closed:boolean,hasVisit:boolean){
 if(hasVisit)return "checkout";
 if(hasDuty)return "checkin";
 return closed?"closed":"attendance";
}
