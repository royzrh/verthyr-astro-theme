import { z } from 'astro/zod'
import { AstroError } from 'astro/errors'

function unwrap<T>(result: { success: true; data: T } | { success: false; error: z.ZodError }, message: string): T {
  if (!result.success) {
    throw new AstroError(message, result.error.issues.map(issue => {
      const path = issue.path.map(String).join('.')
      return path ? path + ': ' + issue.message : issue.message
    }).join('\n'))
  }
  return result.data
}

export function parseWithFriendlyErrors<T extends z.ZodType>(schema: T, input: z.input<T>, message: string): z.output<T> {
  return unwrap(schema.safeParse(input), message)
}

export async function parseAsyncWithFriendlyErrors<T extends z.ZodType>(schema: T, input: z.input<T>, message: string): Promise<z.output<T>> {
  return unwrap(await schema.safeParseAsync(input), message)
}
