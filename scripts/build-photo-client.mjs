import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import path from 'node:path'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const require=createRequire(import.meta.resolve('astro'))
const {build,loadEnv}=await import(pathToFileURL(require.resolve('vite')).href)
const env=loadEnv('production',root,'PUBLIC_')
await build({root,configFile:false,logLevel:'warn',define:{
 'import.meta.env.PUBLIC_SUPABASE_URL':JSON.stringify(env.PUBLIC_SUPABASE_URL||''),
 'import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY':JSON.stringify(env.PUBLIC_SUPABASE_PUBLISHABLE_KEY||''),
},build:{outDir:'dist/shared',emptyOutDir:false,lib:{entry:path.join(root,'src/libs/photo-client.ts'),formats:['es'],fileName:()=> 'photo-client.js'},rollupOptions:{output:{inlineDynamicImports:true}}}})
console.log('Built shared photography authentication client.')
