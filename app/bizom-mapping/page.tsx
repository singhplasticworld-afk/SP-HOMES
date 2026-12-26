import {headers} from "next/headers";
import {chatOwner,adminSessionActive} from "../../lib/admin-auth";
import {BrandLogo} from "../brand-logo";
import MappingDirectory from "./directory";
export const dynamic="force-dynamic";
export default async function Page(){const h=await headers();const allowed=chatOwner(h)||await adminSessionActive(h);return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Bizom Mapping</small></div><a className="secondary" href="/bizom-history">History</a><a className="secondary" href="/admin">Operations</a></div><main className="distBody">{allowed?<MappingDirectory/>:<section className="panel"><h1>Admin login required</h1><a className="primary" href="/admin">Open secure Admin login</a></section>}</main></div>}
