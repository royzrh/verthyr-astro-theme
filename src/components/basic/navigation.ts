export const menuNames: Record<string,string>={'博客':'Blog','研究':'Inquiry','相册':'Photography','项目':'Projects','时刻':'Moments','友链':'Links','关于':'About'}
export const blogCategories = [
  {slug:'all', zh:'全部', en:'All'},
  {slug:'daily', zh:'文字', en:'Writing'},
  {slug:'research', zh:'学术', en:'Academic'},
  {slug:'tech', zh:'技术', en:'Technical'},
  {slug:'travel', zh:'旅行', en:'Travel'}
]
export const isBlogMenu=(item:{title:string;link:string})=>item.link==='/blog/research'||item.title==='Blog'||item.link==='/blog/all'
