import {headers} from "next/headers";
import {chatOwner,adminSessionActive} from "../../lib/admin-auth";
import {BrandLogo} from "../brand-logo";
import Archive from "./archive";
export const dynamic="force-dynamic";
export default async function BizomHistory(){const h=await headers();if(!chatOwner(h)&&!await adminSessionActive(h))return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Secondary Sales History</small></div></div><main className="distBody"><section className="panel"><h1>Admin login required</h1><a className="primary" href="/admin">Open secure Admin login</a></section></main></div>;return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Secondary Sales History</small></div><a className="secondary" href="/admin">Back to Operations</a></div><main className="distBody"><Archive/></main></div>}
