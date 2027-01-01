import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {chatOwner,adminSessionActive} from "../lib/admin-auth";
import {distributor} from "../lib/distributor-auth";
import Operations from "./operations-client";
export const dynamic="force-dynamic";
export default async function Home(){
 const h=await headers();
 const passwordSession=await adminSessionActive(h);
 if(!chatOwner(h)&&!passwordSession){
  // Keep Admin as the priority; a returning distributor resumes the portal.
  let distributorSignedIn=false;
  try{distributorSignedIn=!!await distributor(new Request("https://localhost/",{headers:h}))}catch{distributorSignedIn=false}
  if(distributorSignedIn)redirect("/distributor");
  redirect("/sales-order");
 }
 return <Operations adminPasswordSession={passwordSession}/>;
}
