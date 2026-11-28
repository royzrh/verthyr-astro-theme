import {extractExif} from './photo-exif.mjs'
import {formatCamera,formatPhotoDate} from '../../tools/photo-editor/format.js'
const canvasBlob=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.type==='image/webp'?resolve(blob):reject(Error('当前浏览器不支持 WebP 编码，请使用最新版 Chrome、Edge 或 Safari。')),'image/webp',quality/100))
const base64=bytes=>{let result='';for(let i=0;i<bytes.length;i+=16384)result+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(result)}
// Match the current published photography collection. Targets are soft, not
// a reason to inflate small files or destroy detail in complex photographs.
export const photoPresets={
 standard:{edge:1600,q:[88,86,82,78],target:180*1024,ceiling:280*1024,minEdge:1280},
 hero:{edge:1600,q:[92,88,84,80],target:220*1024,ceiling:300*1024,minEdge:1440},
 cover:{edge:1600,q:[90,86,82,78],target:200*1024,ceiling:280*1024,minEdge:1280},
 portrait:{edge:1600,q:[88,84,80,78],target:140*1024,ceiling:220*1024,minEdge:1200,square:true},
 destination:{edge:1080,q:[95,90,86,82,78],target:120*1024,ceiling:180*1024,minEdge:900},
}
export async function preparePhoto(file,mode='standard',onStage=()=>{}){
 if(!file||file.size>64*1024*1024)throw Error('单张原图最大 64 MB。')
 const preset=photoPresets[mode];if(!preset)throw Error('图片用途无效。')
 // Extract and freeze the original EXIF before decoding or drawing pixels.
 onStage('正在读取原始 EXIF')
 const raw=new Uint8Array(await file.arrayBuffer()),exif=extractExif(raw)
 const jpeg=raw[0]===255&&raw[1]===216,png=raw[0]===137&&String.fromCharCode(...raw.slice(1,4))==='PNG',webp=String.fromCharCode(...raw.slice(0,4))==='RIFF'&&String.fromCharCode(...raw.slice(8,12))==='WEBP',tiff=['II','MM'].includes(String.fromCharCode(...raw.slice(0,2)))
 if(!jpeg&&!png&&!webp&&!tiff)throw Error('请使用 JPEG、PNG、WebP 或浏览器支持的 TIFF 原图。HEIC/RAW 请先在本地转换为保留 EXIF 的 JPEG。')
 const fixedExif=Object.freeze({...exif,...(exif.gps?{gps:Object.freeze({...exif.gps})}:{})})
 const id=crypto.randomUUID(),src='images/editor/'+id+'.webp'
 const photo={id,title:file.name.replace(/\.[^.]+$/,''),category:'landscape',src,film:'Digital',camera:'',aperture:'',shutter:'',focal:'',location:'',date:'',desc:'',...fixedExif}
 if(fixedExif.camera){photo.cameraOriginal=fixedExif.camera;photo.camera=formatCamera(fixedExif.camera)}
 if(fixedExif.capturedAt)photo.date=formatPhotoDate(fixedExif.capturedAt)
 const exifFound=Object.keys(fixedExif).length>0
 onStage(exifFound?'EXIF 已读取并锁定，正在压缩 WebP':'未读取到 EXIF，正在压缩 WebP')
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})
 try{
  if(bitmap.width*bitmap.height>100000000)throw Error('图片像素过大。')
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法处理图片。')
  const side=Math.min(bitmap.width,bitmap.height)
  const cropWidth=preset.square?side:bitmap.width,cropHeight=preset.square?side:bitmap.height
  const cropX=Math.floor((bitmap.width-cropWidth)/2),cropY=Math.floor((bitmap.height-cropHeight)/2)
  const originalEdge=Math.max(cropWidth,cropHeight)
  const draw=edge=>{const ratio=Math.min(1,edge/originalEdge);canvas.width=Math.max(1,Math.round(cropWidth*ratio));canvas.height=Math.max(1,Math.round(cropHeight*ratio));ctx.drawImage(bitmap,cropX,cropY,cropWidth,cropHeight,0,0,canvas.width,canvas.height)}
  draw(preset.edge)
  let blob,quality
  for(const q of preset.q){quality=q;blob=await canvasBlob(canvas,q);if(blob.size<=preset.target)break}
  // Only resize further for unusually detailed images above the soft ceiling.
  if(blob.size>preset.ceiling&&originalEdge>preset.minEdge){
   draw(preset.minEdge)
   for(const q of preset.q.slice(1)){quality=q;blob=await canvasBlob(canvas,q);if(blob.size<=preset.ceiling)break}
  }
  const metadata={...fixedExif,...(fixedExif.camera?{cameraOriginal:fixedExif.camera,camera:photo.camera}:{})}
  return {photo,upload:{src,base64:base64(new Uint8Array(await blob.arrayBuffer())),exif:metadata},report:{originalBytes:file.size,bytes:blob.size,width:canvas.width,height:canvas.height,quality,exifFound,square:!!preset.square,targetBytes:preset.target,overTarget:blob.size>preset.ceiling}}
 }finally{bitmap.close()}
}
