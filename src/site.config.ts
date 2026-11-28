import type { CardListData, Config, IntegrationUserConfig, ThemeUserConfig } from './types'
export const theme: ThemeUserConfig = {
  title: 'Verthyr', author: 'Verthyr', author_en: 'Verthyr',
  description: '面向个人网站、技术写作、学术展示与摄影的双语编辑式 Astro 主题。',
  description_en: 'A bilingual, editorial Astro theme for personal websites, technical writing, research and photography.',
  favicon: '/brand/verthyr-stacked-favicon-486d03082bc2.svg',
  locale: { lang: 'zh-CN', attrs: 'zh_CN', dateLocale: 'zh-CN', dateOptions: {year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Shanghai'} },
  logo: { src: 'src/assets/avatar.webp', alt: 'Verthyr 的头像' },
  titleDelimiter: '', prerender: true, npmCDN: 'https://cdn.jsdelivr.net/npm', head: [], customCss: [],
  header: { menu: [
    {title:'博客',link:'/blog/all'}, {title:'研究',link:'/academic'},
    {title:'相册',link:'/photography'},
    {title:'时刻',link:'/moments'}, {title:'友链',link:'/links'}, {title:'关于',link:'/about'}
  ] },
  footer: {registration: {}, credits: true, social: {github:'https://github.com/royzrh/verthyr-astro-theme'}},
  content: {externalLinksContent:' ↗', blogPageSize:15, externalLinkArrow:true, share:[]},
  personal: { location:'Example City', githubUsername:'', email:'',
    blogStartDate:'2026-01-01T00:00:00+08:00', domains:{main:new URL(process.env.SITE_URL||'https://example.com').host} }
}
export const integ: IntegrationUserConfig = {
  links: {logbook:[],applyTip:[]},
  typography:{class:'break-words prose prose-axi dark:prose-invert dark:prose-axi prose-headings:font-medium'},
  mediumZoom:{enable:true,selector:'.prose .zoomable',options:{className:'zoomable'}}
}
export const terms: CardListData = {title:'站点说明',list:[]}
export const siteURL=process.env.SITE_URL || 'https://example.com'
export default {...theme,integ} as Config
