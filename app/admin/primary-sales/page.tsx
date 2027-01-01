import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {chatOwner,adminSessionActive} from "../../../lib/admin-auth";
import PrimarySalesClient from "./primary-sales-client";
export const dynamic="force-dynamic";
export default async function Page(){const h=await headers();if(!chatOwner(h)&&!await adminSessionActive(h))redirect("/admin");return <PrimarySalesClient/>}