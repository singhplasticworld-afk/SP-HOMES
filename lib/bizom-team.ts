import type {SourceGroup} from "./bizom-directory";
// Bizom Active Users > For, 26 Dec 2026. Area 29 is under Neelkanth Traders.
// Keep server-side. Source roles never confer application permissions.
const firms:Record<number,string>={
3:"Aadesh Traders",4:"CHANDNI ENTERPRISE",5:"DEV ENTERPRISE",6:"KUBER STORE",7:"MANISH SALES AGENCY",8:"MNP INTERNATIONAL",10:"NISARG MARKETING (BHARUCH)",12:"PATVA SALES CORPORATION",13:"R K & SONS",14:"SANGHAVI ENTERPRISE",15:"SANGHVI BROTHERS",16:"SANTOSHI AGENCY",17:"SHREE GOPAL ENTERPRISE",18:"SHREE MAHAKALI TRADERS",19:"SHREE NANDKISHOR PLASTIC",20:"SIDDHARTH SALES CORPORATION",21:"SUCHI ENTERPRISE",22:"ZULELAL PLASTIC STORE",50:"ACTION HOME WORLD",52:"DIPAK SCRAP",58:"SHRI BHAWANI VASAN BHANDAR",61:"VIHALKRUPA CUTTER CENTRE",
27:"AAYAT TEX",28:"BHUVIK HARDWARE",29:"GALAXY MARKETING",30:"NEELKANTH TRADERS",31:"NITIN TRADING COMPANY AND HARDWARE",32:"OMSAI ENTERPRISES",33:"RELAIBLE TRADING COMPANY",34:"SHAYADRI SERVICES",35:"SHRI SHARADA AGENCY",36:"SUPREME SALES DIVISION",37:"VINAYAK DISTRIBUTORS",38:"VRUDDHI SALES CORPORATION",57:"SHREE RADHEY PIPE FITTING & SANITARY",62:"ARIHANT TRADERS",63:"RAJENDRA SALES",64:"SAAD TRADERS",69:"AMOGH ENTERPRISES",88:"JIT ENTERPRISES",73:"Omkar Agencies",65:"Baldev Marketing",68:"SP TRADERS",71:"R S ENTERPRISE"};
const team:[number,string,number[],string?][]=[
 [4,"MAHESH GORLE",[3,4,5,6,7,8,10,12,13,14,15,16,17,18,19,20,21,22,50,52,58,61]],
 [5,"HARSHAL DESHPANDE",[27,28,29,30,31,32,33,34,35,36,37,38,57,62,63,64,69]],
 [6,"GIRISH JAIN",[62,88,73,64,36,38]],
 [8,"SANTOSH CHOUDHRY",[31,32,63,64,65,68,71,27]],
 [16,"GANESH BIDWAI",[30],"AHMEDNAGAR"]
];
const norm=(s:string)=>(s||"").trim().toUpperCase().replace(/\s+/g," ");
export function bizomTeam(groups:SourceGroup[]){
 return team.map(([id,name,ids,area])=>({id,name,username:teamLogins[id],area,role:area?"Distributor salesman":"Distributor sales manager",firms:ids.map(n=>{
 const code=n===71?"SPD71":"SPD-"+String(n).padStart(2,"0");
 const matches=groups.filter(g=>norm(g.code)===code || norm(g.name)===norm(firms[n]));
 const g=matches.length===1 && norm(matches[0].name)===norm(firms[n]) && (!norm(matches[0].code)||norm(matches[0].code)===code)?matches[0]:undefined;
 return {code,firm:firms[n],groupId:g?.id};
 })}));
}
export const teamLogins:Record<number,string>={4:"SPEG01",5:"SPEM02",6:"SPEM03",8:"SPEM05",16:"SPEM09"};
export function includeTeamGroups(groups:SourceGroup[]){
 const all=[...groups];
 for(const [key,name] of Object.entries(firms)){
  const code=key==="71"?"SPD71":"SPD-"+key.padStart(2,"0");
  if(!all.some(g=>norm(g.code)===code||norm(g.name)===norm(name)))
   all.push({id:"team-"+code,code,name,count:0,beats:[],salesmen:[]});
 }
 return all;
}
