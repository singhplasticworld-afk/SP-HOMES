import {BrandLogo} from "../brand-logo";
import {headers} from "next/headers";
import {chatOwner,adminSessionActive} from "../../lib/admin-auth";
import {AdminLoginForm} from "./login-form";
import {getChatGPTUser,chatGPTSignInPath,chatGPTSignOutPath} from "../chatgpt-auth";
import Operations from "../operations-client";
import {ensureMasterImports} from "../../lib/state-server";
import styles from "./login.module.css";
export const dynamic="force-dynamic";
export default async function AdminPage(){
 // Run the fixed one-time deployment import without exposing any state to the login page.
 try{await ensureMasterImports()}catch(error){console.error("Master data startup import failed",error instanceof Error?error.message:"Unknown error");}
 const h=await headers(),passwordSession=await adminSessionActive(h);
 if(chatOwner(h)||passwordSession)return <Operations adminPasswordSession={passwordSession}/>;
 const user=await getChatGPTUser();
 return <div className="distributor"><div className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Factory & Admin Portal</small></div></div><main className="distBody authBody"><section className="panel">
 <div className={styles.intro}>
 <h1 data-testid="admin-login-heading">Admin Login</h1>
 <p data-testid="admin-login-intro">Use your SP HOMES login ID and password to open the operations dashboard.</p>
 </div>
 <AdminLoginForm/>
 <section className={styles.portals} aria-labelledby="other-portals-heading">
 <h2 id="other-portals-heading" data-testid="other-portals-heading">Other portals</h2>
 <a data-testid="staff-portal-link" className="secondary wide" href="/staff">Production / Packing Staff Login</a>
 <a data-testid="distributor-portal-link" className="secondary wide" href="/sales-order">Distributor Order Login</a>
 <a data-testid="salesman-portal-link" className="secondary wide" href="/company-field-sales">Salesman Login</a>
 </section>
 <details className={styles.recovery} open={!!user} data-testid="owner-recovery-panel">
 <summary data-testid="owner-recovery-toggle">Owner account recovery</summary>
 <div className={styles.recoveryBody}>
 <p data-testid="owner-recovery-help">Only for the owner recovering admin access. Regular admin sign-in above does not require a ChatGPT account.</p>
 {!user?<><p data-testid="owner-recovery-instructions">Continue with the ChatGPT account that originally owns SP HOMES Operations.</p><a data-testid="owner-recovery-sign-in" className="secondary wide" href={chatGPTSignInPath("/admin")} target="_top">Continue with ChatGPT</a></>:<><p data-testid="owner-recovery-error" className="warning">This ChatGPT account is not authorised for factory access.</p><p data-testid="owner-recovery-account"><b>Signed in as:</b><br/>{user.email}</p><a data-testid="owner-recovery-switch-account" className="secondary wide" href={chatGPTSignOutPath("/admin")} target="_top">Switch ChatGPT account</a></>}
 </div>
 </details>
 </section><footer>SP HOMES · Sachin Plastics</footer></main></div>
}
