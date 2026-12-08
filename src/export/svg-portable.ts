/**
 * Portable SVG frames.
 *
 * lottie-web writes SVG for browsers. A track matte there is a `<mask mask-type="alpha">` that
 * `<use>`s the matte layer kept in `<defs>`, and an inverted matte flips that layer's alpha with
 * an feComponentTransfer filter. Design tools follow neither: Figma cannot resolve a `<use>`
 * inside a mask and ignores the filter, so an inverted matte hides its layer for good and an
 * alpha matte is dropped, showing the whole layer. `makePortableSvg` rewrites a frame into plain
 * SVG 1.1 that renders the same in browsers and in design tools:
 *
 * - every `<use>` becomes a copy of what it references;
 * - an alpha matte becomes a plain (luminance) mask whose copy paints white: the same alpha;
 * - an inverted alpha matte becomes a white rect with the copy painted black over it: no filter;
 * - hidden subtrees go, and so does a layer whose matte draws nothing (its matte layer is out
 *   of range): browsers draw nothing for it, but an importer drops the empty mask instead;
 * - whatever `<defs>` nothing references any more is dropped;
 * - `xlink:href` keeps its usual prefix (serializers otherwise invent `ns1:href`, which
 *   importers that look for `xlink:href` miss).
 *
 * Mattes whose layer holds raster images cannot be repainted without a filter: those keep
 * lottie-web's markup (with the `<use>` inlined), which browsers still render.
 */

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/'

/** `url(#id)`, also with quotes or a document URL before the hash (lottie-web's locationHref). */
const URL_REF = /url\(\s*(['"]?)[^#'")]*#([^'")\s]+)\1\s*\)/g
const HIDDEN_STYLE = /(?:^|;)\s*display\s*:\s*none\s*(?:;|$)/i

/** Elements `display` does not apply to: they render only through a reference. */
const NEVER_RENDERED = new Set([
  'defs',
  'mask',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'pattern',
  'filter',
  'symbol',
  'marker',
  'style',
])
const GRAPHICS = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'image',
  'use',
  'foreignObject',
])
/** Content a fill or stroke color cannot repaint. */
const UNPAINTABLE = new Set(['image', 'foreignObject'])

/** Rewrites `svg` (a detached copy of lottie-web's live SVG) in place. */
export function makePortableSvg(svg: SVGSVGElement): void {
  rewriteMattes(svg)
  inlineUses(svg)
  removeHidden(svg)
  removeEmptyMasked(svg)
  pruneDefs(svg)
  fixXlinkPrefix(svg)
}

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

function descendants(root: Element): Element[] {
  return Array.from(root.getElementsByTagName('*'))
}

function idMap(root: Element): Map<string, Element> {
  const ids = new Map<string, Element>()
  for (const el of descendants(root)) {
    const id = el.getAttribute('id')
    if (id && !ids.has(id)) ids.set(id, el)
  }
  return ids
}

function hrefOf(el: Element): string | null {
  return el.getAttribute('href') ?? el.getAttributeNS(XLINK_NS, 'href')
}

/** The id a `#id` link or a `url(#id)` reference points to. */
function targetId(ref: string | null): string | null {
  if (!ref) return null
  if (ref.startsWith('#')) return ref.slice(1)
  URL_REF.lastIndex = 0
  return URL_REF.exec(ref)?.[2] ?? null
}

/** A deep copy without ids, so it never clashes with the original. */
function copyOf(el: Element): Element {
  const copy = el.cloneNode(true) as Element
  copy.removeAttribute('id')
  for (const child of descendants(copy)) child.removeAttribute('id')
  return copy
}

function isHidden(el: Element): boolean {
  return el.getAttribute('display') === 'none' || HIDDEN_STYLE.test(el.getAttribute('style') ?? '')
}

/* -------------------------------------------------------------------------- */
/*                                 Track mattes                               */
/* -------------------------------------------------------------------------- */

interface Matte {
  kind: 'alpha' | 'luma' | 'inverted'
  /** The matte layer the mask draws (lottie-web keeps it in `<defs>`). */
  source: Element
  /** Inverted mattes: lottie-web's comp-sized rect the inversion covers. */
  area?: Element
}

/** An feComponentTransfer that maps alpha 0 → 1 and 1 → 0, and nothing else. */
function invertsAlpha(filter: Element): boolean {
  if (filter.localName !== 'filter' || filter.children.length !== 1) return false
  const transfer = filter.children[0]
  if (transfer.localName !== 'feComponentTransfer' || transfer.children.length !== 1) return false
  const func = transfer.children[0]
  const values = (func.getAttribute('tableValues') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  return (
    func.localName === 'feFuncA' &&
    func.getAttribute('type') === 'table' &&
    values.length === 2 &&
    values[0] === 1 &&
    values[1] === 0
  )
}

/** Recognizes the three track-matte masks lottie-web's SVG renderer writes. */
function readMatte(mask: Element, ids: Map<string, Element>): Matte | null {
  if (mask.children.length !== 1) return null
  const only = mask.children[0]
  const type = mask.getAttribute('mask-type')
  if (only.localName === 'use') {
    const source = ids.get(targetId(hrefOf(only)) ?? '')
    if (!source) return null
    return { kind: type === 'alpha' ? 'alpha' : 'luma', source }
  }
  // Inverted: <g filter="(alpha 1 - a)"><rect opacity="0"/><use/></g>
  if (only.localName !== 'g' || type !== 'alpha' || only.children.length !== 2) return null
  const [area, use] = Array.from(only.children)
  const filter = ids.get(targetId(only.getAttribute('filter')) ?? '')
  if (area.localName !== 'rect' || use.localName !== 'use' || !filter || !invertsAlpha(filter)) {
    return null
  }
  const source = ids.get(targetId(hrefOf(use)) ?? '')
  return source ? { kind: 'inverted', source, area } : null
}

/**
 * Returns a painter for one color. It paints every fill and stroke of a subtree in that color.
 * Opacities stay, and so does a gradient's per-stop opacity (through a copy of the gradient
 * whose stops all take the color), so the subtree keeps its exact alpha. The painter returns
 * false, changing nothing, when the subtree holds something paint cannot reach (images).
 */
function painter(ids: Map<string, Element>, color: string): (root: Element) => boolean {
  /** Gradient id → its single-color copy's id. */
  const gradients = new Map<string, string>()

  const paintFor = (value: string): string => {
    const id = targetId(value)
    const gradient = id ? ids.get(id) : undefined
    if (!id || !gradient || !/^(linear|radial)Gradient$/.test(gradient.localName)) return color
    let copyId = gradients.get(id)
    if (!copyId) {
      copyId = `${id}_${color.replace('#', '')}`
      while (ids.has(copyId)) copyId += '_'
      const copy = copyOf(gradient)
      copy.setAttribute('id', copyId)
      for (const stop of descendants(copy)) {
        if (stop.localName === 'stop') stop.setAttribute('stop-color', color)
      }
      gradient.after(copy)
      ids.set(copyId, copy)
      gradients.set(id, copyId)
    }
    return `url(#${copyId})`
  }

  return (root) => {
    const all = [root, ...descendants(root)]
    if (all.some((el) => UNPAINTABLE.has(el.localName))) return false
    // Unset fills inherit this instead of black.
    if (!root.hasAttribute('fill')) root.setAttribute('fill', color)
    for (const el of all) {
      for (const name of ['fill', 'stroke']) {
        const value = el.getAttribute(name)
        if (value !== null && value.trim() !== 'none') el.setAttribute(name, paintFor(value))
      }
    }
    return true
  }
}

function rewriteMattes(svg: SVGSVGElement): void {
  const ids = idMap(svg)
  // White keeps luminance equal to alpha: the same mask with or without mask-type support.
  const paintWhite = painter(ids, '#ffffff')
  // Black over white: luminance is 1 − alpha of the matte, as lottie-web's filter computed.
  const paintBlack = painter(ids, '#000000')
  for (const mask of Array.from(svg.getElementsByTagName('mask'))) {
    const matte = readMatte(mask, ids)
    if (!matte) continue
    const copy = copyOf(matte.source)
    if (matte.kind === 'luma') {
      mask.replaceChildren(copy)
    } else if (matte.kind === 'alpha') {
      if (!paintWhite(copy)) continue
      mask.replaceChildren(copy)
    } else {
      if (!paintBlack(copy)) continue
      const backdrop = svg.ownerDocument.createElementNS(SVG_NS, 'rect')
      for (const name of ['x', 'y', 'width', 'height']) {
        const value = matte.area?.getAttribute(name)
        if (value != null) backdrop.setAttribute(name, value)
      }
      backdrop.setAttribute('fill', '#ffffff')
      mask.replaceChildren(backdrop, copy)
    }
    mask.removeAttribute('mask-type')
  }
}

/* -------------------------------------------------------------------------- */
/*                                    <use>                                   */
/* -------------------------------------------------------------------------- */

function inlineUses(svg: SVGSVGElement): void {
  // Bounded: a copy can bring in more <use> elements, and a broken file could loop.
  for (let guard = 0; guard < 10_000; guard++) {
    const use = svg.getElementsByTagName('use')[0]
    if (!use) return
    const ids = idMap(svg)
    const target = ids.get(targetId(hrefOf(use)) ?? '')
    if (!target || target.contains(use)) {
      use.remove()
      continue
    }
    const copy = copyOf(target)
    const x = Number(use.getAttribute('x') ?? 0) || 0
    const y = Number(use.getAttribute('y') ?? 0) || 0
    const transform = [use.getAttribute('transform'), x || y ? `translate(${x},${y})` : null]
      .filter(Boolean)
      .join(' ')
    if (transform) {
      const g = svg.ownerDocument.createElementNS(SVG_NS, 'g')
      g.setAttribute('transform', transform)
      g.appendChild(copy)
      use.replaceWith(g)
    } else {
      use.replaceWith(copy)
    }
  }
}

/* -------------------------------------------------------------------------- */
/*                                   Clean-up                                 */
/* -------------------------------------------------------------------------- */

/** Ids referenced by `url(#…)` or `#…` links; references are made local on the way. */
function referencedIds(svg: SVGSVGElement): Set<string> {
  const used = new Set<string>()
  for (const el of [svg, ...descendants(svg)]) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.localName === 'href') {
        const id = attr.value.startsWith('#') ? attr.value.slice(1) : null
        if (id) used.add(id)
        continue
      }
      if (!attr.value.includes('url(')) continue
      const local = attr.value.replace(URL_REF, (_, _q: string, id: string) => {
        used.add(id)
        return `url(#${id})`
      })
      if (local !== attr.value) el.setAttributeNS(attr.namespaceURI, attr.name, local)
    }
  }
  return used
}

function holdsReferenced(el: Element, used: Set<string>): boolean {
  return [el, ...descendants(el)].some((node) => {
    const id = node.getAttribute('id')
    return !!id && used.has(id)
  })
}

/** Drops what is not drawn (layers out of range, transparent ones), unless referenced. */
function removeHidden(svg: SVGSVGElement): void {
  const used = referencedIds(svg)
  for (const el of descendants(svg)) {
    if (!svg.contains(el) || NEVER_RENDERED.has(el.localName) || !isHidden(el)) continue
    if (!holdsReferenced(el, used)) el.remove()
  }
}

/** An element masked by a mask that draws nothing is invisible: drop it, not just the mask. */
function removeEmptyMasked(svg: SVGSVGElement): void {
  const empty = new Set<string>()
  for (const mask of Array.from(svg.getElementsByTagName('mask'))) {
    const id = mask.getAttribute('id')
    if (id && !descendants(mask).some((el) => GRAPHICS.has(el.localName))) empty.add(id)
  }
  if (!empty.size) return
  for (const el of descendants(svg)) {
    if (svg.contains(el) && empty.has(targetId(el.getAttribute('mask')) ?? '')) el.remove()
  }
}

/** Removes `<defs>` entries nothing references (repeated: one may hold another's reference). */
function pruneDefs(svg: SVGSVGElement): void {
  for (;;) {
    const used = referencedIds(svg)
    const dead = Array.from(svg.getElementsByTagName('defs'))
      .flatMap((defs) => Array.from(defs.children))
      .filter((el) => el.localName !== 'style' && !used.has(el.getAttribute('id') ?? ''))
    if (!dead.length) break
    for (const el of dead) el.remove()
  }
  for (const defs of Array.from(svg.getElementsByTagName('defs'))) {
    if (!defs.children.length) defs.remove()
  }
}

/* -------------------------------------------------------------------------- */
/*                                    xlink                                   */
/* -------------------------------------------------------------------------- */

/**
 * lottie-web sets `href` in the XLink namespace without a prefix, and declares `xmlns:xlink` as
 * a plain attribute the serializer does not see: the output gets `ns1:href`. Re-set the links
 * with the prefix and declare the namespace properly (or not at all when nothing links).
 */
function fixXlinkPrefix(svg: SVGSVGElement): void {
  svg.removeAttribute('xmlns:xlink')
  let linked = false
  for (const el of descendants(svg)) {
    const value = el.getAttributeNS(XLINK_NS, 'href')
    if (value === null) continue
    el.removeAttributeNS(XLINK_NS, 'href')
    el.setAttributeNS(XLINK_NS, 'xlink:href', value)
    linked = true
  }
  if (linked) svg.setAttributeNS(XMLNS_NS, 'xmlns:xlink', XLINK_NS)
}
