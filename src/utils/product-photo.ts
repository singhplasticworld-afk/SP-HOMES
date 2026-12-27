const TYPES=["image/jpeg","image/png","image/webp"];
export async function prepareProductPhoto(file:File){
 if(!TYPES.includes(file.type))throw Error("Choose a JPG, PNG or WebP photo.");
 if(!file.size||file.size>10*1024*1024)throw Error("Choose a photo smaller than 10 MB.");
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw Error("Choose a photo smaller than 40 megapixels.");
  const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("This device could not prepare the photo.");
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Unable to resize the photo.")),"image/jpeg",0.85));
  if(blob.size>5*1024*1024)throw Error("This photo is too large. Please choose a smaller image.");
  return {blob,name:file.name.replace(/\.[^.]+$/,"")+".jpg"};
 }catch(e){throw new Error(e instanceof Error&&e.name!=="EncodingError"?e.message:"Unable to read this photo. Please choose a valid JPG, PNG or WebP image.");}
 finally{URL.revokeObjectURL(url)}
}