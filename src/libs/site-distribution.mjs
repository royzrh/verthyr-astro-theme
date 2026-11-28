import {siCloudflare,siGithub,siVercel} from 'simple-icons'

const sites = [{platform:'Cloudflare',address:new URL(process.env.SITE_URL||'https://example.com').host,icon:siCloudflare}]

function distribution(en) {
  const cards=sites.map(({platform,address,label,icon,image})=>{
    const graphic=image
      ? `<span class="distribution-logo" style="display:block;width:24px;height:24px;flex:0 0 24px;--distribution-logo:url('${image}')" aria-hidden="true"></span>`
      : icon
      ? `<svg width="24" height="24" style="display:block;width:24px;height:24px;flex:0 0 24px" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${icon.path}"/></svg>`
      : '<svg width="24" height="24" style="display:block;width:24px;height:24px;flex:0 0 24px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6.5h14M5 17.5h14"/></svg>'
    return `<a class="distribution-card" href="https://${address}" target="_blank" rel="noopener noreferrer"><span class="distribution-icon distribution-icon-${platform.toLowerCase().replaceAll(' ','-')}">${graphic}</span><span class="distribution-copy"><span class="distribution-platform">${platform}</span><span class="distribution-address">${label || address.replace(/\/$/,'')}</span></span><span class="distribution-arrow" aria-hidden="true">→</span></a>`
  }).join('')
  return `<section class="profile-section site-distribution" aria-labelledby="distribution"><h2 id="distribution">${en?'Distribution':'网页分发'}</h2><p>${en?'The Verthyr demo is hosted on Cloudflare Pages.':'Verthyr 主题演示站部署于 Cloudflare Pages。'}</p><div class="distribution-links">${cards}</div><p class="distribution-note">${en?'The public repository provides the theme source and installation guide.':'主题源码与安装指南可在公开 GitHub 仓库获取。'}</p></section>`
}

export const siteDistribution = {zh:distribution(false),en:distribution(true)}
