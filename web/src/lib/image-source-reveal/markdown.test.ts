import { describe, expect, it } from 'vitest'

import {
  imageAttrsToText,
  type ImageBlockAttrs,
  imageBlockAttrsToText,
  textToImageAttrs,
  textToImageBlockAttrs,
} from '#lib/image-source-reveal/markdown'

function writeAndRead(attrs: ImageBlockAttrs, text: string) {
  return {
    written: imageBlockAttrsToText(attrs),
    read: textToImageBlockAttrs(text),
  }
}

describe('imageAttrsToText', () => {
  it('formats src and alt without a title', () => {
    expect(
      imageAttrsToText({
        src: 'https://example.com/a.png',
        alt: 'a cat',
        title: '',
      }),
    ).toBe('![a cat](https://example.com/a.png)')
  })

  it('formats src, alt, and title', () => {
    expect(
      imageAttrsToText({
        src: 'https://example.com/a.png',
        alt: 'a cat',
        title: 'my cat',
      }),
    ).toBe('![a cat](https://example.com/a.png "my cat")')
  })
})

describe('imageBlockAttrsToText', () => {
  it('formats the ratio as a 2-decimal alt slot', () => {
    expect(
      imageBlockAttrsToText({
        src: 'https://example.com/a.png',
        alt: null,
        caption: '',
        ratio: 1,
      }),
    ).toBe('![1.00](https://example.com/a.png)')
  })

  it('includes the caption as the title', () => {
    expect(
      imageBlockAttrsToText({
        src: 'https://example.com/a.png',
        alt: null,
        caption: 'my cat',
        ratio: 0.85,
      }),
    ).toBe('![0.85](https://example.com/a.png "my cat")')
  })
})

describe('textToImageAttrs', () => {
  it('parses src and alt without a title', () => {
    expect(textToImageAttrs('![a cat](https://example.com/a.png)')).toEqual({
      src: 'https://example.com/a.png',
      alt: 'a cat',
      title: '',
    })
  })

  it('parses src, alt, and title', () => {
    expect(
      textToImageAttrs('![a cat](https://example.com/a.png "my cat")'),
    ).toEqual({
      src: 'https://example.com/a.png',
      alt: 'a cat',
      title: 'my cat',
    })
  })

  it('round-trips through imageAttrsToText', () => {
    const attrs = {
      src: 'https://example.com/a.png',
      alt: 'a cat',
      title: 'my cat',
    }
    expect(textToImageAttrs(imageAttrsToText(attrs))).toEqual(attrs)
  })

  it('returns null for text that is not image markdown', () => {
    expect(textToImageAttrs('not an image')).toBeNull()
  })

  it('round-trips a title containing a double quote', () => {
    const attrs = {
      src: 'https://example.com/a.png',
      alt: 'a cat',
      title: 'a "cool" cat',
    }
    expect(textToImageAttrs(imageAttrsToText(attrs))).toEqual(attrs)
  })

  it('round-trips an alt containing a bracket', () => {
    const attrs = {
      src: 'https://example.com/a.png',
      alt: 'cat [1]',
      title: 'my cat',
    }
    expect(textToImageAttrs(imageAttrsToText(attrs))).toEqual(attrs)
  })

  it('round-trips a src containing a paren', () => {
    const attrs = {
      src: 'https://example.com/a(1).png',
      alt: 'a cat',
      title: 'my cat',
    }
    expect(textToImageAttrs(imageAttrsToText(attrs))).toEqual(attrs)
  })

  it('round-trips a src containing whitespace', () => {
    const attrs = {
      src: 'https://example.com/a b.png',
      alt: 'a cat',
      title: 'my cat',
    }
    expect(textToImageAttrs(imageAttrsToText(attrs))).toEqual(attrs)
  })
})

describe('textToImageBlockAttrs', () => {
  it('parses the alt slot as the ratio', () => {
    expect(
      textToImageBlockAttrs('![0.85](https://example.com/a.png "my cat")'),
    ).toEqual({
      src: 'https://example.com/a.png',
      alt: null,
      caption: 'my cat',
      ratio: 0.85,
    })
  })

  it('falls back to ratio 1 when the alt slot is not a number', () => {
    expect(
      textToImageBlockAttrs('![a cat](https://example.com/a.png)'),
    ).toEqual({
      src: 'https://example.com/a.png',
      alt: 'a cat',
      caption: '',
      ratio: 1,
    })
  })

  it('reads an alt slot without decimals as alt text', () => {
    expect(textToImageBlockAttrs('![0](https://example.com/a.png)')).toEqual({
      src: 'https://example.com/a.png',
      alt: '0',
      caption: '',
      ratio: 1,
    })
  })

  it('round-trips through imageBlockAttrsToText', () => {
    const attrs = {
      src: 'https://example.com/a.png',
      alt: null,
      caption: 'my cat',
      ratio: 0.85,
    }
    expect(textToImageBlockAttrs(imageBlockAttrsToText(attrs))).toEqual(attrs)
  })

  it.each([
    { alt: null, ratio: 0.75, slot: '0.75' },
    { alt: 'A red barn', ratio: 1, slot: 'A red barn' },
    { alt: 'A red barn', ratio: 0.75, slot: 'A red barn|0.75' },
    { alt: 'a|b', ratio: 1, slot: 'a|b' },
    { alt: '0.75', ratio: 1, slot: '0.75|1.00' },
    { alt: 'x|0.75', ratio: 1, slot: 'x|0.75|1.00' },
    { alt: '', ratio: 1, slot: '' },
  ])('keeps alt $alt at ratio $ratio as "$slot"', ({ alt, ratio, slot }) => {
    const text = `![${slot}](https://example.com/a.png)`
    const attrs = {
      src: 'https://example.com/a.png',
      alt,
      caption: '',
      ratio,
    }

    expect(writeAndRead(attrs, text)).toEqual({ written: text, read: attrs })
  })

  it.each([
    { slot: '0.00', alt: null },
    { slot: 'A red barn|0.00', alt: 'A red barn|0.00' },
  ])('reads "$slot" at ratio 1 instead of 0', ({ slot, alt }) => {
    expect(
      textToImageBlockAttrs(`![${slot}](https://example.com/a.png)`),
    ).toEqual({
      src: 'https://example.com/a.png',
      alt,
      caption: '',
      ratio: 1,
    })
  })

  it('writes a ratio of 0 as the default ratio', () => {
    expect(
      imageBlockAttrsToText({
        src: 'https://example.com/a.png',
        alt: null,
        caption: '',
        ratio: 0,
      }),
    ).toBe('![1.00](https://example.com/a.png)')
  })

  it('returns null for text that is not image markdown', () => {
    expect(textToImageBlockAttrs('not an image')).toBeNull()
  })
})
