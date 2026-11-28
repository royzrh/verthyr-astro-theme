/**
 * Sort posts by updatedDate when present, otherwise by publishDate.
 * @template {{ data: { publishDate: Date, updatedDate?: Date | null } }} T
 * @param {T[]} collections
 * @returns {T[]}
 */
export function sortByEffectiveDate(collections) {
  return [...collections].sort((a, b) => {
    const aDate = (a.data.updatedDate ?? a.data.publishDate).getTime()
    const bDate = (b.data.updatedDate ?? b.data.publishDate).getTime()
    return bDate - aDate || b.data.publishDate.getTime() - a.data.publishDate.getTime()
  })
}
