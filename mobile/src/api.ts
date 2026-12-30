import Constants from 'expo-constants';
import type {Session} from './types';
export const backendUrl=String(Constants.expoConfig?.extra?.backendUrl||process.env.EXPO_PUBLIC_BACKEND_URL||'').replace(/\/$/,'');
export const endpoint=(path:string)=>`${backendUrl}/api/mobile${path}`;
export class ApiError extends Error{constructor(message:string,public status:number){super(message)}}
let unauthorized:(token:string)=>void=()=>{};
export function onSessionExpired(handler:(token:string)=>void){unauthorized=handler;return()=>{unauthorized=()=>{}}}
export async function request<T>(path:string,options:RequestInit={},session?:Session):Promise<T>{
 if(!backendUrl)throw Error('Server address is not configured for this build.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 let response:Response;
 try{response=await fetch(endpoint(path),{...options,signal:controller.signal,credentials:'omit',headers:{'Content-Type':'application/json',...(session?{'Authorization':`Bearer ${session.token}`,'X-SP-Mobile-Realm':session.realm}:{}),...options.headers}})}
 finally{clearTimeout(timer)}
 const data=await response.json().catch(()=>({error:'Server returned an unreadable response.'}));
 if(!response.ok){if(response.status===401&&session)unauthorized(session.token);throw new ApiError(data.error||`Request failed (${response.status}).`,response.status)}
 return data as T;
}
export const apiGet=<T>(path:string,session:Session)=>request<T>(path,{},session);
export const apiPost=<T>(path:string,data:unknown,session?:Session)=>request<T>(path,{method:'POST',body:JSON.stringify(data)},session);