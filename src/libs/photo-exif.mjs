const ascii=(bytes,start,length)=>String.fromCharCode(...bytes.subarray(start,start+length))
export function readExif(buffer){
 if(!buffer?.length)return {}
 try{
  const base=ascii(buffer,0,6)==='Exif\0\0'?6:0
  const b=buffer.subarray(base),view=new DataView(b.buffer,b.byteOffset,b.byteLength),little=ascii(b,0,2)==='II'
  if(!little&&ascii(b,0,2)!=='MM')return {}
  const u16=o=>{if(o<0||o+2>b.length)throw Error();return view.getUint16(o,little)}
  const u32=o=>{if(o<0||o+4>b.length)throw Error();return view.getUint32(o,little)}
  const i32=o=>view.getInt32(o,little)
  const sizes={1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8},visited=new Set()
  function ifd(offset){
   if(visited.has(offset))return {};visited.add(offset)
   const count=u16(offset);if(count>1000)throw Error();const tags={}
   for(let i=0;i<count;i++){
    const at=offset+2+i*12,tag=u16(at),type=u16(at+2),n=u32(at+4),size=sizes[type]
    if(!size||n>100000)continue
    const start=n*size<=4?at+8:u32(at+8);if(start+n*size>b.length)continue
    if(type===2){tags[tag]=new TextDecoder().decode(b.subarray(start,start+n)).replace(/\0.*$/s,'').trim();continue}
    const values=[]
    for(let j=0;j<n;j++){const pos=start+j*size;values.push(type===3?u16(pos):type===4?u32(pos):type===9?i32(pos):type===5?(u32(pos+4)?u32(pos)/u32(pos+4):0):type===10?(i32(pos+4)?i32(pos)/i32(pos+4):0):b[pos])}
    tags[tag]=n===1?values[0]:values
   }
   return tags
  }
  if(u16(2)!==42)return {}
  const root=ifd(u32(4)),exif=root[34665]?ifd(root[34665]):{},gps=root[34853]?ifd(root[34853]):{}
  const round=x=>Number(Number(x).toFixed(3)),result={}
  result.camera=root[272]?(String(root[272]).toLowerCase().includes(String(root[271]||'').toLowerCase())?root[272]:[root[271],root[272]].filter(Boolean).join(' ')):(root[271]||'')
  if(exif[33437])result.aperture='f/'+round(exif[33437])
  if(exif[33434])result.shutter=exif[33434]<1?'1/'+Math.round(1/exif[33434])+'s':round(exif[33434])+'s'
  if(exif[37386])result.focal=round(exif[37386])+'mm'
  if(exif[34855])result.iso=String(Array.isArray(exif[34855])?exif[34855][0]:exif[34855])
  if(exif[42036])result.lens=exif[42036]
  const date=exif[36867]||exif[36868]||root[306]
  if(typeof date==='string')result.capturedAt=date.replace(/^(\d{4}):(\d{2}):(\d{2})/,'$1-$2-$3')
  if(Array.isArray(gps[2])&&Array.isArray(gps[4])){
   const degree=v=>v[0]+v[1]/60+v[2]/3600
   const lat=degree(gps[2])*(gps[1]==='S'?-1:1),lon=degree(gps[4])*(gps[3]==='W'?-1:1)
   if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)result.gps={latitude:lat,longitude:lon,altitude:gps[6]!=null?gps[6]*(gps[5]===1?-1:1):null}
  }
  return Object.fromEntries(Object.entries(result).filter(([,v])=>v!==''&&v!=null))
 }catch{return {}}
}

// Extract original EXIF before any rasterization. JPEG APP1, PNG eXIf, WebP EXIF and TIFF.
export function extractExif(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 if(b.length<8)return {}
 if(['II','MM'].includes(ascii(b,0,2)))return readExif(b)
 if(b[0]===0xff&&b[1]===0xd8){
  let p=2
  while(p+4<=b.length&&b[p]===0xff){
   while(b[p]===0xff)p++
   const marker=b[p++];if(marker===0xda||marker===0xd9)break
   if(marker===1||(marker>=0xd0&&marker<=0xd7))continue
   if(p+2>b.length)break
   const n=v.getUint16(p);if(n<2||p+n>b.length)break
   if(marker===0xe1&&ascii(b,p+2,6)==='Exif\0\0')return readExif(b.subarray(p+2,p+n))
   p+=n
  }
 }
 if(b[0]===137&&ascii(b,1,3)==='PNG'){
  for(let p=8;p+12<=b.length;){const n=v.getUint32(p);if(p+12+n>b.length)break;if(ascii(b,p+4,4)==='eXIf')return readExif(b.subarray(p+8,p+8+n));p+=12+n}
 }
 if(ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WEBP'){
  for(let p=12;p+8<=b.length;){const n=v.getUint32(p+4,true);if(p+8+n>b.length)break;if(ascii(b,p,4)==='EXIF')return readExif(b.subarray(p+8,p+8+n));p+=8+n+n%2}
 }
 return {}
}
