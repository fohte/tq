import {
  linkAttr,
  linkSchema,
  sanitizeLinkHref,
} from '@milkdown/kit/preset/commonmark'

// Pasting and copying rebuild links from their DOM, and Milkdown empties the
// `href` of a scheme it does not allow (e.g. `obsidian:`), so the destination
// also travels in an attribute of its own.
const DESTINATION_ATTR = 'data-link-destination'

export const linkDestinationSchema = linkSchema.extendSchema(
  (prev) => (ctx) => ({
    ...prev(ctx),
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs: (dom) => ({
          href: dom.getAttribute(DESTINATION_ATTR) ?? dom.getAttribute('href'),
          title: dom.getAttribute('title'),
        }),
      },
    ],
    toDOM: (mark) => [
      'a',
      {
        ...ctx.get(linkAttr.key)(mark),
        ...mark.attrs,
        href: sanitizeLinkHref(mark.attrs['href']),
        [DESTINATION_ATTR]: String(mark.attrs['href']),
      },
    ],
  }),
)
