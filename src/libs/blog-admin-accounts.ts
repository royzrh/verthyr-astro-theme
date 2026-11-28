import {siteAuthClient} from './site-auth-client'

type RegisteredAccount = {
  email: string
  nickname: string | null
  registered_at: string
  confirmed: boolean
  last_sign_in_at: string | null
}

const pageSize = 50
const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai'})
const displayDate = (value: string | null) => value ? dateFormat.format(new Date(value)) : '—'

export function setupAdminAccounts(preview: boolean) {
  const panel = document.querySelector<HTMLElement>('#admin-accounts-panel')!
  const status = document.querySelector<HTMLElement>('#admin-accounts-status')!
  const table = panel.querySelector<HTMLElement>('.admin-accounts-table')!
  const rows = table.querySelector('tbody')!
  const previous = document.querySelector<HTMLButtonElement>('#admin-accounts-prev')!
  const next = document.querySelector<HTMLButtonElement>('#admin-accounts-next')!
  const retry = document.querySelector<HTMLButtonElement>('#admin-accounts-retry')!
  let page = 0
  let requestedPage = 0
  let pending: AbortController | undefined

  function clear() {
    pending?.abort()
    rows.replaceChildren()
    table.hidden = previous.hidden = next.hidden = retry.hidden = true
    status.textContent = ''
  }

  async function load(targetPage: number) {
    clear()
    requestedPage = targetPage
    const request = new AbortController()
    pending = request
    status.textContent = '正在读取注册账号…'
    try {
      let data: RegisteredAccount[] = []
      if (preview) {
        data = [{email: 'preview@example.com', nickname: '示例账号', registered_at: '2026-11-20T04:00:00Z', confirmed: true, last_sign_in_at: null}]
      } else {
        const api = await siteAuthClient()
        const result = await api.rpc('roy_admin_registered_accounts', {
          p_offset: targetPage * pageSize, p_limit: pageSize + 1,
        }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(15000)]))
        if (result.error) {
          if (result.error.code === '42501') throw new Error('当前账号没有查看注册账号的权限。')
          if (result.error.code === 'PGRST202') throw new Error('账号列表服务尚未部署。')
          throw new Error('无法读取注册账号，请稍后重试。')
        }
        data = result.data || []
      }
      if (request.signal.aborted) return
      const displayed = data.slice(0, pageSize)
      for (const account of displayed) {
        const row = rows.insertRow()
        const labels = ['邮箱','昵称','邮箱状态','注册时间','最近登录']
        for (const [index, value] of [
          account.email, account.nickname || '—', account.confirmed ? '已验证' : '待验证',
          displayDate(account.registered_at), displayDate(account.last_sign_in_at),
        ].entries()) {
          const cell = row.insertCell()
          cell.textContent = value
          cell.dataset.label = labels[index]
          if (index === 2) cell.dataset.verified = String(account.confirmed)
        }
      }
      page = targetPage
      table.hidden = !displayed.length
      previous.hidden = page === 0
      next.hidden = data.length <= pageSize
      status.textContent = preview ? '预览数据' : displayed.length ? `第 ${page + 1} 页 · ${displayed.length} 个账号` : '本页暂无账号。'
    } catch (error) {
      if (request.signal.aborted) return
      status.textContent = error instanceof Error ? error.message : '无法读取注册账号，请稍后重试。'
      retry.hidden = false
    }
  }

  previous.addEventListener('click', () => { void load(page - 1) })
  next.addEventListener('click', () => { void load(page + 1) })
  retry.addEventListener('click', () => { void load(requestedPage) })

  return {
    show() { panel.hidden = false; void load(0) },
    hide() { panel.hidden = true; clear() },
  }
}
