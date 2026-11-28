export function formatCamera(value){
 return String(value||'').replace(/NIKON\s+CORPORATION\s*/gi,'').replace(/\bNIKON\b/gi,'Nikon').replace(/Ⅲ/g,'III').replace(/Ⅱ/g,'II').replace(/\bZ\s*(\d+)_2\b/gi,'Z$1II').replace(/\bZ\s*(\d+)\s*(III|II)\b/gi,'Z$1$2').trim()
}
export function formatPhotoDate(value){
 return String(value||'').replace(/(\d{1,2}:\d{2}):\d{2}(?:\.\d+)?(?=$|[ Z+-])/g,'$1')
}
export function formatPhotoLocation(value){
 return String(value??'').replace(/\s*·\s*/g,' ').trim()
}
