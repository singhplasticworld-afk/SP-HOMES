// Compress repair photos before they reach private managed storage.
export async function prepareMouldPhoto(file:File){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Choose a JPG, PNG or WebP mould photo.");
 if(!file.size||file.size>15*1024*1024)throw Error("Choose a photo smaller than 15 MB.");
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw Error("Choose a photo smaller than 40 megapixels.");
  const scale=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("This device could not prepare the photo.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const encode=(quality:number)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not resize the photo.")),"image/jpeg",quality));
  let blob=await encode(.82);if(blob.size>5*1024*1024)blob=await encode(.65);
  if(blob.size>5*1024*1024)throw Error("This photo is too large. Retake it at a lower resolution.");
  return {blob,name:file.name.replace(/\.[^.]+$/,"_")+"mould.jpg"};
 }finally{URL.revokeObjectURL(url)}
}