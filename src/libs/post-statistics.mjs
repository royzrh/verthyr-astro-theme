/**
 * @param {Array<{data:{draft?:boolean,publishDate:Date,updatedDate?:Date}}>} posts
 * @param {number} now
 * @returns {Date|null}
 */
export function latestPublishedDate(posts,now=Date.now()) {
  let latest=null
  for(const {data} of posts) {
    if(data.draft||data.publishDate.getTime()>now)continue
    const timestamp=Math.max(data.publishDate.getTime(),data.updatedDate?.getTime()??0)
    if(latest===null||timestamp>latest)latest=timestamp
  }
  return latest===null?null:new Date(latest)
}
