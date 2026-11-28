import type { MarkdownHeading } from 'astro'

export interface TocItem extends MarkdownHeading {
  subheadings: TocItem[]
}

function cleanHeadingText(text: string): string {
  return text.replace(/\s*#\s*$/, '')
}

export function generateToc(headings: readonly MarkdownHeading[]) {
  const toc: TocItem[] = []
  const stack: TocItem[] = []
  for (const heading of headings.filter(item => item.depth > 1)) {
    const item: TocItem = {...heading, text: cleanHeadingText(heading.text), subheadings: []}
    while (stack.length && stack[stack.length - 1].depth >= item.depth) stack.pop()
    if (stack.length) stack[stack.length - 1].subheadings.push(item)
    else toc.push(item)
    stack.push(item)
  }
  return toc
}
