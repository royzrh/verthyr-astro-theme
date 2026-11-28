import {normalizeBlogURL} from './account-blog-url.mjs'
/** @param {string} password */
export const validAccountPassword=password=>/[A-Z]/.test(password)&&/[a-z]/.test(password)
/** @param {any} result */
function checked(result){if(result.error)throw result.error;return result.data}
/** @param {any} api @param {string} email */
export async function requestAccountCode(api,email){return checked(await api.auth.signInWithOtp({email,options:{shouldCreateUser:false}}))}
/** @param {any} api @param {string} email @param {string} password @param {string} [blogURL] */
export async function registerAccount(api,email,password,blogURL=''){
 if(!validAccountPassword(password))throw {code:'password_case'}
 const blog=normalizeBlogURL(blogURL)
 if(blogURL.trim()&&!blog)throw {code:'blog_url_invalid'}
 return checked(await api.auth.signUp({email,password,options:{data:{password_enabled:true,...(blog?{registration_blog_url:blog}:{})}}}))
}
/** @param {any} api @param {string} email @param {string} password */
export async function loginAccountPassword(api,email,password){return checked(await api.auth.signInWithPassword({email,password}))}
/** @param {any} api @param {string} password */
export async function setAccountPassword(api,password){
 if(!validAccountPassword(password))throw {code:'password_case'}
 const {user}=checked(await api.auth.getUser())
 if(!user?.email_confirmed_at)throw {code:'email_not_confirmed'}
 return checked(await api.auth.updateUser({password,data:{password_enabled:true}}))
}
