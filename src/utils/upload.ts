// Browser upload adapter for this existing Vinext app. Keep the multipart
// boundary browser-generated; managed credentials never enter this module.
export async function uploadForm(url:string,file:Blob,name:string,signal?:AbortSignal){
 const form=new FormData();form.append("file",file,name);
 return fetch(url,{method:"POST",body:form,signal,credentials:"same-origin"});
}

export function uploadErrorMessage(status:number){
 if(status===413)return "This photo is too large to upload. Please choose a smaller image.";
 if(status===415)return "Choose a valid JPG, PNG or WebP photo.";
 if(status===429)return "Too many uploads. Please wait before trying again.";
 if(status===503||status===502)return "Photo storage is temporarily unavailable. Please try again shortly.";
 return "Photo upload failed. Please try again.";
}