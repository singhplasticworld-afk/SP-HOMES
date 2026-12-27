import {BrandLogo} from "../brand-logo";
import {headers} from "next/headers";
import {chatOwner,adminSessionActive} from "../../lib/admin-auth";
import {AdminLoginForm} from "./login-form";
import {getChatGPTUser,chatGPTSignInPath,chatGPTSignOutPath} from "../chatgpt-auth";
import Operations from "../operations-client";
import {ensureMasterImports} from "../../lib/state-server";
export const dynamic="force-dynamic";
export default async function AdminPage(){
 // Run the fixed one-time deployment import without exposing any state to the login page.
 try{await ensureMasterImports()}catch(error){console.error("Master data startup import failed",error instanceof Error?error.message:"Unknown error");}
 const h=await headers(),passwordSession=await adminSessionActive(h);
 if(chatOwner(h)||passwordSession)return <Operations adminPasswordSession={passwordSession}/>;
 const user=await getChatGPTUser();
 return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Factory & Admin Portal</small></div></div><main className="distBody authBody"><section className="panel">
 <h1>Admin Login / फैक्ट्री लॉगिन</h1>
 <AdminLoginForm/>
 <hr/>
 {!user?<><p className="hint">Owner recovery: sign in with the ChatGPT account that owns SP HOMES Operations.</p><a className="primary wide" href={chatGPTSignInPath("/admin")} target="_top">Sign in with ChatGPT</a></>:<><p className="warning">This ChatGPT account is not authorised for factory access.</p><div className="hint"><b>Signed in as:</b><br/>{user.email}</div><p>Use the ChatGPT account that owns SP HOMES Operations.</p><a className="primary wide" href={chatGPTSignOutPath("/admin")} target="_top">Switch ChatGPT account</a></>}
 <a className="secondary wide" href="/staff">Production / Packing Staff Login</a><a className="secondary wide" href="/sales-order">Distributor Order Login</a><a className="secondary wide" href="/company-field-sales">Salesman Login</a>
 </section><footer>SP HOMES · Sachin Plastics</footer></main></div>
}
