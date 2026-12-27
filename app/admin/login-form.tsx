"use client";
import {useState} from "react";
import styles from "./login.module.css";
export function AdminLoginForm(){
 const [username,setUsername]=useState("sphomes_admin"),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [showPassword,setShowPassword]=useState(false);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;setError("");setBusy(true);
  try{
   const r=await fetch("/api/admin-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"login",username,password})});
   const d=await r.json().catch(()=>null) as {error?:string}|null;
   if(!r.ok||!d)throw Error(d?.error||"Sign-in is temporarily unavailable. Please try again.");
   setPassword("");setShowPassword(false);window.location.replace("/admin");
  }catch(e){setError(e instanceof TypeError?"Unable to connect. Check your connection and try again.":e instanceof Error?e.message:"Unable to sign in.");}
  finally{setBusy(false);}
 }
 return <form className={styles.form} onSubmit={submit} aria-busy={busy}>
  <label>Admin Login ID<input data-testid="admin-login-username" autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={busy} maxLength={40} value={username} onChange={e=>setUsername(e.target.value)}/></label>
  <div className={styles.passwordField}>
   <label htmlFor="admin-password">Password</label>
   <div className={styles.passwordRow}>
    <input id="admin-password" data-testid="admin-login-password" type={showPassword?"text":"password"} autoComplete="current-password" required disabled={busy} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} aria-describedby={error?"admin-login-error":undefined}/>
    <button data-testid="admin-password-toggle" type="button" className={styles.passwordToggle} aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} aria-controls="admin-password" disabled={busy} onClick={()=>setShowPassword(!showPassword)}>{showPassword?"Hide":"Show"}</button>
   </div>
  </div>
  {error&&<p id="admin-login-error" data-testid="admin-login-error" className="warning" role="alert">{error}</p>}
  <button data-testid="admin-login-submit" className={`primary wide ${styles.submit}`} disabled={busy}>{busy?"Signing in…":"Admin Sign In"}</button>
 </form>;
}

export function AdminSignOut(){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function logout(){
  setBusy(true);
  try{
   const r=await fetch("/api/admin-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"logout"})});
   if(!r.ok)throw Error("Unable to sign out. Retry.");window.location.replace("/admin");
  }catch(e){setError(e instanceof Error?e.message:"Unable to sign out.");setBusy(false)}
 }
 return <><button className="smallButton" type="button" onClick={logout} disabled={busy}>{busy?"Signing out…":"Sign out"}</button>{error&&<span role="alert">{error}</span>}</>;
}

export function AdminPasswordForm({recovery}:{recovery:boolean}){
 const [current,setCurrent]=useState(""),[password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
 async function save(e:React.FormEvent){
  e.preventDefault();if(password!==confirm){setError("Passwords do not match.");return}
  setBusy(true);setError("");setDone(false);
  try{
   const r=await fetch("/api/admin-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"change",currentPassword:current,password})});
   const d=await r.json() as {error?:string};if(!r.ok)throw Error(d.error||"Unable to change password.");
   setCurrent("");setPassword("");setConfirm("");setDone(true);
  }catch(e){setError(e instanceof Error?e.message:"Unable to change password.");}
  finally{setBusy(false);}
 }
 return <form onSubmit={save}><label>Admin Login ID<input readOnly value="sphomes_admin"/></label>
  {!recovery&&<label>Current password<input type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={e=>setCurrent(e.target.value)}/></label>}
  <label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
  <label>Confirm new password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
  <p className="hint">Use at least 12 characters with letters and numbers. All other Admin password sessions will be signed out.</p>
  {error&&<p className="warning" role="alert">{error}</p>}{done&&<p role="status">Admin password changed successfully.</p>}
  <button className="primary wide" disabled={busy}>{busy?"Saving…":"Save new password"}</button>
 </form>;
}
