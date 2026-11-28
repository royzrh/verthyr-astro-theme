import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'
const blog=defineCollection({
 loader:glob({pattern:'**/*.{md,mdx}',base:'./src/content/blog'}),
 schema:({image})=>z.object({
 title:z.string(),description:z.string().default(''),publishDate:z.coerce.date(),updatedDate:z.coerce.date().optional(),
 category:z.string().default('daily'),tags:z.array(z.string()).default([]),draft:z.boolean().default(false),
 locale:z.enum(['zh','en']).default('zh'),permalink:z.string().regex(/^[a-z0-9-]+$/),
 heroImage:z.object({src:z.union([z.string().startsWith("/"),image(),z.url()]),alt:z.string().optional(),width:z.number().optional(),height:z.number().optional(),color:z.string().optional()}).optional(),
 pixivLink:z.string().optional(),pdfUrl:z.string().optional()
 })
})
export const collections={blog}
