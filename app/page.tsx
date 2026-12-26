import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {chatOwner,adminSessionActive} from "../lib/admin-auth";
import Operations from "./operations-client";
export const dynamic="force-dynamic";
export default async function Home(){
 const h=await headers();
 const passwordSession=await adminSessionActive(h);
 if(!chatOwner(h)&&!passwordSession)redirect("/sales-order");
 return <Operations adminPasswordSession={passwordSession}/>;
}
