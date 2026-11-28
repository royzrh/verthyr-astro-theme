import * as richComments from './comment-rich.mjs'
import {siteAuthClient} from './site-auth-client'
import {commentConfig} from './comment-config'
import './account-auth'
import './moments-client'
import {accountAvatar,loadAccountAvatars} from './account-avatar'
import {momentWeathers} from './moments-style'

// Main site and photography site share the Supabase client and persistent session.
if(commentConfig.configured){
 void siteAuthClient().then(api=>{Object.assign(window,{RoyPhotoClient:api,RoyPhotoWeathers:momentWeathers,RoyRichComments:richComments,RoyPhotoAvatars:{create:accountAvatar,load:(ids:(string|null)[])=>loadAccountAvatars(api,ids)}});window.dispatchEvent(new Event('roy-photo-ready'))})
}
