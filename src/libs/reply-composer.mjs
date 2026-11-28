// Keep one editor instance, moving it beside the selected comment without losing drafts.
export function createReplyComposer({form, composer, t}) {
  const home = document.createComment('comment composer home')
  form.before(home)
  const drafts = new Map()
  let target = null
  const key = row => row?.id ?? 'new-comment'
  const editor = () => form.querySelector('.roy-rich-editor')
  const findItem = list => [...list.querySelectorAll('[data-comment-id]')].find(item => item.dataset.commentId === target?.id)
  function mount(list) {
    const item = target && findItem(list)
    if (item) item.querySelector('[data-reply-slot]').append(form)
    else home.after(form)
  }
  function select(row, list, {focus = false} = {}) {
    if (composer.busy) return false
    if (key(row) !== key(target)) {
      drafts.set(key(target), composer.draft())
      composer.clear()
      composer.setValue(drafts.get(key(row)) ?? '')
    }
    target = row
    form.classList.toggle('is-inline-reply', Boolean(row))
    form.querySelector('[data-reply-context]').hidden = !row
    form.querySelector('[data-reply-label]').textContent = row ? t(`回复 ${row.author_name}`, `Replying to ${row.author_name}`) : ''
    form.querySelector('button[type=submit]').textContent = row ? t('发表回复', 'Post reply') : t('发表留言', 'Post message')
    const status = form.querySelector('[data-post-status]')
    if (status) status.textContent = ''
    mount(list)
    if (focus) {
      editor()?.focus({preventScroll: true})
      const frame = form.querySelector('.roy-rich-frame') ?? form
      frame.scrollIntoView({block: 'nearest', behavior: 'instant'})
    }
    return true
  }
  return {
    get target() { return target },
    select,
    clearCurrent() { drafts.delete(key(target)); composer.clear() },
    clearAll() { drafts.clear(); composer.clear() },
    beforeRender() {
      const active = form.contains(document.activeElement)
      const selection = document.getSelection()
      const caret = active && selection?.rangeCount && editor()?.contains(selection.anchorNode)
        ? {start: selection.getRangeAt(0).startContainer, startOffset: selection.getRangeAt(0).startOffset, end: selection.getRangeAt(0).endContainer, endOffset: selection.getRangeAt(0).endOffset} : null
      home.after(form)
      return {active, caret}
    },
    afterRender(list, state) {
      if (target && !findItem(list)) {
        // A removed target must never silently turn its draft into a new comment.
        select(null, list)
      } else mount(list)
      if (state.active) {
        editor()?.focus({preventScroll: true})
        if (state.caret) {
          const {start,startOffset,end,endOffset} = state.caret
          if (form.contains(start) && form.contains(end)) {
            const range = document.createRange()
            range.setStart(start,startOffset); range.setEnd(end,endOffset)
            const selection = document.getSelection()
            selection.removeAllRanges(); selection.addRange(range)
          }
        }
      }
    }
  }
}
