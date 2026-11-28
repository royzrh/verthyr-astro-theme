import type {APIRoute} from 'astro'
import {loadPhotography} from '@/libs/photography-online.mjs'
export const GET: APIRoute = async () => {
  if (!import.meta.env.DEV && import.meta.env.PUBLIC_BLOG_AUTH_URL) return new Response(null,{status:404})
  const {readFile,readdir} = await import('node:fs/promises')
  const {resolve} = await import('node:path')
  const {model,records} = await loadPhotography(async (path:string) => {
    try{return await readFile(resolve(process.cwd(),path),'utf8')}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error}
  })
  const assets=(await readdir(resolve(process.cwd(),'public/zz/images'),{recursive:true})).filter(path=>/\.(?:jpe?g|png|webp|avif)$/i.test(path)).map(path=>'images/'+path)
  return Response.json({model,revision:'preview',records:[...records],assets})
}
