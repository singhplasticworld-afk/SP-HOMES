"use client";
import {useEffect,useRef,useState} from "react";
import {ImagePlus,ImageOff,Upload} from "lucide-react";
import {uploadForm,uploadErrorMessage} from "@/src/utils/upload";
import {prepareProductPhoto} from "@/src/utils/product-photo";
import {productPhoto} from "../lib/product-photo-source";
import styles from "./product-management.module.css";

export default function ProductPhotoField({code,photoId,onChange,busy,onBusy}:{code:string;photoId?:string|null;onChange:(id:string|null)=>void;busy:boolean;onBusy:(busy:boolean)=>void}){
 const input=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null),mounted=useRef(true);
 const [uploading,setUploading]=useState(false),[error,setError]=useState(""),[brokenSource,setBrokenSource]=useState("");
 const source=productPhoto({code,photoId}).photo;
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;active.current?.abort();onBusy(false)}},[onBusy]);
 const upload=async(file?:File)=>{
  if(!file||uploading||busy)return;
  const controller=new AbortController();active.current=controller;setUploading(true);onBusy(true);setError("");
  const timeout=setTimeout(()=>controller.abort(),60000);
  try{
   const {blob,name}=await prepareProductPhoto(file);if(controller.signal.aborted)throw Error("Upload cancelled. Please try again.");
   const response=await uploadForm("/api/product-photos",blob,name,controller.signal);
   const data=await response.json().catch(()=>null) as {id?:string;error?:string}|null;
   if(!response.ok||!data?.id)throw Error(data?.error||uploadErrorMessage(response.status));
   if(mounted.current){onChange(data.id);setBrokenSource("");}
  }catch(e){if(mounted.current)setError(controller.signal.aborted?"Photo upload timed out. Please try again.":e instanceof Error?e.message:"Photo upload failed. Please try again.");}
  finally{clearTimeout(timeout);active.current=null;if(mounted.current){setUploading(false);onBusy(false);}if(input.current)input.current.value="";}
 };
 return <section className={styles.photoField} data-testid="product-photo-field" aria-busy={uploading}>
  <h3 data-testid="product-photo-heading">Main product photo <small>(optional)</small></h3>
  <div className={styles.photoPreview} data-testid="product-photo-preview">
   {source&&brokenSource!==source?<img key={source} data-testid="product-photo-image" src={source} alt={code?`${code} main product photo`:"Main product photo"} onError={()=>setBrokenSource(source)}/>:<div data-testid="product-photo-placeholder">{source?<ImageOff size={30}/>:<ImagePlus size={30}/>}<span>{source?"Photo could not load. Try replacing it.":"Add a clear photo of your product"}</span></div>}
  </div>
  <input ref={input} data-testid="product-photo-input" aria-label="Choose main product photo" type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading||busy} onChange={e=>void upload(e.target.files?.[0])}/>
  <div className={styles.photoActions}>
   <button data-testid="product-photo-upload" type="button" className="secondary" disabled={uploading||busy} onClick={()=>input.current?.click()}><Upload size={17}/>{uploading?"Uploading…":source?"Replace photo":"Upload photo"}</button>
   {source&&<button data-testid="product-photo-remove" type="button" className="secondary" disabled={uploading||busy} onClick={()=>{onChange(null);setError("");setBrokenSource("");}}>Remove photo</button>}
  </div>
  {uploading&&<p data-testid="product-photo-upload-status" role="status">Preparing and uploading your photo. Please wait before saving.</p>}
  {error&&<p data-testid="product-photo-error" className="warning" role="alert">{error}</p>}
  <p className={styles.muted} data-testid="product-photo-help">One JPG, PNG or WebP, up to 10 MB. Large images are resized without cropping. Select Save Product to keep photo changes.</p>
 </section>;
}