import {headers} from "next/headers";
import {redirect} from "next/navigation";
import {BrandLogo} from "../../brand-logo";
import {chatOwner,adminSessionActive} from "../../../lib/admin-auth";
import {AdminPasswordForm} from "../login-form";
export const dynamic="force-dynamic";
export default async function SecurityPage(){
 const h=await headers(),recovery=chatOwner(h);
 if(!recovery&&!await adminSessionActive(h))redirect("/admin");
 return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Factory & Admin Portal</small></div></div><main className="distBody authBody"><section className="panel">
 <h1>Admin Password</h1>
 {recovery&&<p className="hint">Verified ChatGPT owner — set or reset the independent Admin password.</p>}
 <AdminPasswordForm recovery={recovery}/>
 <a className="secondary wide" data-testid="historical-discount-archive-link" href="/admin/discount-archive">Historical discount archive (read-only)</a>
 <a className="secondary wide" href="/admin">Back to Admin</a>
 </section><footer>SP HOMES · Sachin Plastics</footer></main></div>;
}
