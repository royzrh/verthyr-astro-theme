export const MOMENT_PHOTO_BUCKET='moment-photos'
export const MAX_PHOTO_BYTES=262144
export function validMomentPhotoPath(path){return typeof path==='string'&&/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path)}
export function photoSize(bytes){return bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB'}
let nativeWebP
async function encodeWebP(canvas,context,quality){
 if(nativeWebP!==false){
  let blob
  try{blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality))}catch{/* Fall through to the local encoder. */}
  if(blob?.type==='image/webp'){nativeWebP=true;return blob}
  // Safari can return a PNG instead of the requested WebP without throwing.
  nativeWebP=false
 }
 try{
  const encoderURL='/shared/webp-encoder/encode.js?v=1.5.0'
  const {default:encode}=await import(/* @vite-ignore */ encoderURL)
  return await encode(context.getImageData(0,0,canvas.width,canvas.height),Math.round(quality*100))
 }catch(error){throw new Error('photo-webp',{cause:error})}
}
export async function compressMomentPhoto(file){
 if(!file||!file.size)throw Error('photo-format')
 const type=(file.type||'').toLowerCase().split(';')[0]
 if(!['image/jpeg','image/jpg','image/pjpeg','image/png','image/webp','image/avif','image/heic','image/heif'].includes(type)&&! /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name||''))throw Error('photo-format')
 if(file.size>32*1048576)throw Error('photo-file-size')
 let source,objectURL=''
 try{
  try{source=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{
   objectURL=URL.createObjectURL(file);source=new Image();source.src=objectURL;try{await source.decode()}catch(error){throw new Error('photo-decode',{cause:error})}
  }
  const width=source.naturalWidth||source.width,height=source.naturalHeight||source.height
  if(!width||!height||width*height>128000000)throw Error('photo-dimensions')
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');if(!context)throw Error('photo-canvas')
  let scale=Math.min(1,1600/Math.max(width,height)),blob
  for(let attempt=0;attempt<5;attempt++){
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';context.drawImage(source,0,0,canvas.width,canvas.height)
   for(const quality of [.82,.72,.62]){
    blob=await encodeWebP(canvas,context,quality)
    if(!blob||blob.type!=='image/webp')throw Error('photo-webp')
    if(blob.size<=160*1024)return {blob,width:canvas.width,height:canvas.height,originalBytes:file.size}
   }
   scale*=.8
  }
  if(!blob||blob.size>MAX_PHOTO_BYTES)throw Error('photo-size')
  return {blob,width:canvas.width,height:canvas.height,originalBytes:file.size}
 }finally{source?.close?.();if(objectURL)URL.revokeObjectURL(objectURL)}
}
