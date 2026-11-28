/** Shared validation for Astro collections and the local content checker.
 * @template T
 * @param {typeof import('astro/zod').z} z
 * @param {() => import('astro/zod').z.ZodType<T>} image
 */
export function contentSchemas(z, image) {
  const externalURL=z.string().url().refine(value=>/^https?:\/\//.test(value),'Use an http:// or https:// URL')
  const resourceURL=z.union([externalURL,z.string().regex(/^\/(?!\/)[^\s\\]*$/,'Use an absolute site path or HTTP(S) URL')])
  const shared={
    title:z.string().trim().min(1).max(60),
    description:z.string().trim().min(1).max(160),
    publishDate:z.coerce.date(),
    updatedDate:z.coerce.date().optional(),
    heroImage:z.object({src:image(),alt:z.string().optional(),inferSize:z.boolean().optional(),width:z.number().positive().optional(),height:z.number().positive().optional(),color:z.string().optional()}).optional(),
    tags:z.array(z.string().trim().min(1)).default([]).transform(values=>[...new Set(values.map(v=>v.toLowerCase()==='travel'?'Travel':v.toLowerCase()))]),
    language:z.enum(['zh','en']).optional(),
    draft:z.boolean().default(true),
    comment:z.boolean().default(true)
  }
  const dateOrder=(data,ctx)=>{
    if(data.updatedDate && data.updatedDate<data.publishDate)ctx.addIssue({code:'custom',path:['updatedDate'],message:'updatedDate must not precede publishDate'})
  }
  return {
    blog:z.object({...shared,notificationRequestId:z.string().uuid().optional(),category:z.enum(['daily','research','tech','travel']).default('daily'),albumDestination:z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),pixivLink:z.string().optional(),pdfUrl:resourceURL.optional()}).strict().superRefine(dateOrder),
    research:z.object({...shared,
      kind:z.enum(['paper','project','note']).default('note'),
      status:z.enum(['ongoing','completed','published']).default('ongoing'),
      authors:z.array(z.string().trim().min(1)).default([]),
      venue:z.string().trim().optional(),
      doi:z.string().regex(/^10\.\d{4,9}\/\S+$/,'Use a DOI such as 10.1234/example').optional(),
      featured:z.boolean().default(false),
      links:z.array(z.object({label:z.string().trim().min(1),url:externalURL}).strict()).default([]),
      attachments:z.array(z.object({label:z.string().trim().min(1),url:resourceURL}).strict()).default([])
    }).strict().superRefine(dateOrder)
  }
}
