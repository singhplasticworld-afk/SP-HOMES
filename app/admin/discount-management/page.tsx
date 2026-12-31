import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {adminSessionActive,chatOwner} from "../../../lib/admin-auth";
import DiscountManagement from "./discount-management";

export const dynamic="force-dynamic";
export default async function Page(){const h=await headers();if(!chatOwner(h)&&!await adminSessionActive(h))redirect("/admin");return <DiscountManagement/>}