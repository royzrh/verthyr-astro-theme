// Astro
import type { AstroIntegration } from 'astro'
// Integrations
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'

import { UserConfigSchema, type UserInputConfig } from './types/user-config'
import { parseWithFriendlyErrors } from './utils/error-map'

export default function VerthyrIntegration(opts: UserInputConfig): AstroIntegration {
  let integrations: AstroIntegration[] = []
  return {
    name: 'verthyr-site',
    hooks: {
      'astro:config:setup': async ({ config, updateConfig }) => {
        parseWithFriendlyErrors(
          UserConfigSchema,
          opts,
          'Invalid config passed to verthyr-site integration'
        )

        // Add built-in integrations only if they are not already added by the user through the
        // config or by a plugin.
        const allIntegrations = [...config.integrations, ...integrations]
        if (!allIntegrations.find(({ name }) => name === '@astrojs/sitemap')) {
          integrations.push(sitemap())
        }
        if (!allIntegrations.find(({ name }) => name === '@astrojs/mdx')) {
          integrations.push(mdx({ optimize: true }))
        }

        // Register the site integrations immediately after this integration.
        const selfIndex = config.integrations.findIndex((i) => i.name === 'verthyr-site')
        config.integrations.splice(selfIndex + 1, 0, ...integrations)

        updateConfig({
          scopedStyleStrategy: 'where',
          // If not already configured, default to prefetching all links on hover.
          prefetch: config.prefetch ?? { prefetchAll: true }
        })
      }
    }
  }
}
