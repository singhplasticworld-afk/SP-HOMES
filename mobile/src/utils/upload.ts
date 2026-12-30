import {fetch as expoFetch} from 'expo/fetch';
import {Platform} from 'react-native';
export type UploadFile={uri:string;name:string;mimeType?:string};
export async function uploadForm(url:string,{headers,fields,files}:{headers?:Record<string,string>;fields?:Record<string,string>;files:Record<string,UploadFile|UploadFile[]>}){
 const form=new FormData();
 for(const [key,value] of Object.entries(fields||{}))form.append(key,value);
 for(const [key,items] of Object.entries(files))for(const item of Array.isArray(items)?items:[items]){
  const res=Platform.OS==='web'?await fetch(item.uri):await expoFetch(item.uri);
  if(!res.ok)throw Error('Unable to read selected photo. Choose it again.');
  const blob=await res.blob();
  form.append(key,blob.type===item.mimeType?blob:blob.slice(0,blob.size,item.mimeType||blob.type||'application/octet-stream'),item.name);
 }
 return Platform.OS==='web'?fetch(url,{method:'POST',body:form,headers,credentials:'omit'}):expoFetch(url,{method:'POST',body:form,headers});
}