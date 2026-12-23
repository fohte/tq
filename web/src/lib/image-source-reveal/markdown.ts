import { fromMarkdown } from 'mdast-util-from-markdown'
import { toMarkdown } from 'mdast-util-to-markdown'

export interface ImageAttrs {
  src: string
  alt: string
  title: string
}

export interface ImageBlockAttrs {
  src: string
  alt: string | null
  caption: string
  ratio: number
}

// @milkdown/preset-commonmark's `image` toMarkdown and @milkdown/components'
// `image-block` toMarkdown (which reuses the `image` mdast shape but packs the
// alt text and the resize ratio into the `alt` slot, see
// @milkdown/components/src/image-block/alt.ts) both serialize through
// mdast-util-to-markdown's own `image` handler, so this does too — a
// hand-rolled `![alt](src "title")` template wouldn't escape characters
// (quotes in a title, brackets in an alt, parens/whitespace in a src) the
// same way, breaking the round-trip for any image that has them.
function imageToText(url: string, alt: string, title: string): string {
  return toMarkdown({
    type: 'root',
    children: [
      { type: 'paragraph', children: [{ type: 'image', url, alt, title }] },
    ],
  }).trim()
}

export function imageAttrsToText({ src, alt, title }: ImageAttrs): string {
  return imageToText(src, alt, title)
}

// The `alt` slot rules of @milkdown/components' image-block/alt.ts, which the
// package doesn't export: `0.75` is a ratio without alt text, `text|0.75` is
// both, and anything else is alt text at ratio 1.
const WHOLE_ALT_RATIO = /^\d+\.\d+$/
const ALT_WITH_RATIO = /^(.*)\|(\d+\.\d{2})$/s

function parseBlockAlt(value: string): Pick<ImageBlockAttrs, 'alt' | 'ratio'> {
  if (WHOLE_ALT_RATIO.test(value))
    return { alt: null, ratio: Number(Number(value).toFixed(2)) || 1 }
  const [, alt, suffix] = ALT_WITH_RATIO.exec(value) ?? []
  const ratio = Number(suffix)
  return alt != null && ratio > 0 ? { alt, ratio } : { alt: value, ratio: 1 }
}

function serializeBlockAlt(alt: string | null, ratio: number): string {
  const fixed = ratio.toFixed(2)
  const written = Number(fixed) > 0 ? fixed : '1.00'
  if (alt == null) return written
  if (written !== '1.00') return `${alt}|${written}`
  // Alt text such as `0.75` needs an explicit ratio to read back as text.
  return parseBlockAlt(alt).alt === alt ? alt : `${alt}|${written}`
}

export function imageBlockAttrsToText({
  src,
  alt,
  caption,
  ratio,
}: ImageBlockAttrs): string {
  return imageToText(src, serializeBlockAlt(alt, ratio), caption)
}

function parseImageNode(text: string) {
  const [paragraph] = fromMarkdown(text.trim()).children
  if (paragraph?.type !== 'paragraph' || paragraph.children.length !== 1)
    return null
  const [node] = paragraph.children
  return node?.type === 'image' ? node : null
}

function parseImageText(text: string): ImageAttrs | null {
  const node = parseImageNode(text)
  if (node == null) return null
  return { src: node.url, alt: node.alt ?? '', title: node.title ?? '' }
}

export function textToImageAttrs(text: string): ImageAttrs | null {
  return parseImageText(text)
}

export function textToImageBlockAttrs(text: string): ImageBlockAttrs | null {
  const parsed = parseImageText(text)
  if (parsed == null) return null
  return {
    src: parsed.src,
    caption: parsed.title,
    ...parseBlockAlt(parsed.alt),
  }
}
