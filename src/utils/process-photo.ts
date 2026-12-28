// PLC screens often contain small text: retain more detail than catalogue thumbnails.
export async function prepareProcessPhoto(file:File){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Choose a JPG, PNG or WebP PLC photo.");
 if(!file.size||file.size>15*1024*1024)throw Error("Choose a photo smaller than 15 MB.");
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw Error("Choose a photo smaller than 40 megapixels.");
  const scale=Math.min(1,2560/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("This device could not prepare the PLC photo.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const encode=(quality:number)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not resize the PLC photo.")),"image/jpeg",quality));
  let blob=await encode(.9);if(blob.size>5*1024*1024)blob=await encode(.75);
  if(blob.size>5*1024*1024)throw Error("This PLC photo is too large. Retake it at a lower resolution.");
  return {blob,name:file.name.replace(/\.[^.]+$/,"_")+".jpg"};
 }catch(e){throw Error(e instanceof Error?e.message:"Unable to read the PLC photo.")}
 finally{URL.revokeObjectURL(url)}
}