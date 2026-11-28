import {siteAuthClient} from './site-auth-client'
import {siteAuthComponent} from './blog-site-auth.mjs'

export async function sitePublisherToken(refresh = false) {
  const api = await siteAuthClient()
  const {data, error} = refresh ? await api.auth.refreshSession() : await api.auth.getSession()
  if (error || !data.session) throw new Error('请先登录主站账号。')
  return data.session.access_token
}

export function registerSiteBackend(CMS: any, h: any, createClass: any, onFailure: (error: unknown) => void) {
  const Base = CMS.getBackend('github').BackendClass
  class SiteBackend extends Base {
    authComponent() {
      return siteAuthComponent(this, createClass, h, sitePublisherToken, onFailure)
    }
    async authenticate() {
      this._currentUserPromise = undefined
      const user = await super.authenticate({token: await sitePublisherToken()})
      const api = this.api
      const baseHeaders = api.requestHeaders.bind(api)
      // Decap must always use the current site session, including after refresh.
      // No repository token is ever present in this backend or browser storage.
      api.requestHeaders = async (headers: Record<string, string> = {}) => {
        try {
          this.token = api.token = await sitePublisherToken()
          return baseHeaders(headers)
        } catch (error) { onFailure(error); throw error }
      }
      return user
    }
    restoreUser() { return this.authenticate() }
    async logout() {
      super.logout()
      localStorage.removeItem('decap-cms-user')
      const api = await siteAuthClient()
      await api.auth.signOut({scope: 'local'})
      location.reload()
    }
  }
  CMS.registerBackend('roy-site', SiteBackend)
}
