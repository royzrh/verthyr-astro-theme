import type {SupabaseClient} from '@supabase/supabase-js'
import {commentConfig} from './comment-config'
let promise:Promise<SupabaseClient>|undefined
export function siteAuthClient(){
 return promise??=import('@supabase/supabase-js').then(({createClient})=>createClient(commentConfig.url,commentConfig.key,{
  auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce',storageKey:'hands-auth'},
 }))
}
