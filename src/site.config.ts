// Edit this file to personalize HANDS. Never put private credentials here.
export const siteConfig = {
  title: 'HANDS',
  url: process.env.SITE_URL || 'https://example.com',
  author: 'Your Name',
  description: { zh: '记录生活、思考与创造。', en: 'Notes on life, ideas and making things.' },
  location: { zh: '你的城市', en: 'Your city' },
  avatar: '/images/avatar.svg',
  social: [] as {label:string;url:string}[],
  friends: [{name: 'Roy Zhao', url: 'https://royzhao.cn', description: {zh: 'HANDS 主题作者的个人网站', en: 'Personal website of the HANDS theme author'}}],
  startDate: '2026-01-01',
  animatedBackground: true
}
