// @vitest-environment jsdom
/**
 * Frame SVGs import into design tools: lottie-web's track mattes (a <use> of the matte layer in
 * a mask, an alpha-inverting filter) become plain masks, hidden layers and unused defs go, and
 * links keep the xlink prefix.
 */
import { describe, expect, it } from 'vitest'
import { makePortableSvg } from '../svg-portable'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'

/** Parses markup the way lottie-web builds it (prefix-less xlink hrefs are set afterwards). */
function svgOf(inner: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" viewBox="0 0 100 100">${inner}</svg>`,
    'image/svg+xml',
  )
  return doc.documentElement as unknown as SVGSVGElement
}

const serialize = (svg: Element) => new XMLSerializer().serializeToString(svg)

/** The matte layer kept in defs, as lottie-web writes it for a layer with td: 1. */
const matteSource = (id: string, style = 'display: block;', paint = 'fill="rgb(228,228,228)"') =>
  `<g id="${id}"><g transform="matrix(1,0,0,1,50,50)" style="${style}">` +
  `<path ${paint} fill-opacity="1" d="M0,0 L10,0 L10,10z"/></g></g>`

const invertFilter = (id: string) =>
  `<filter id="${id}" filterUnits="objectBoundingBox" x="0%" y="0%" width="100%" height="100%">` +
  `<feComponentTransfer in="SourceGraphic"><feFuncA type="table" tableValues="1.0 0.0"/>` +
  `</feComponentTransfer></filter>`

const invertedMask = (id: string, source: string, filter: string) =>
  `<mask id="${id}" mask-type="alpha"><g filter="url(#${filter})">` +
  `<rect width="100" height="100" x="0" y="0" fill="#ffffff" opacity="0"/>` +
  `<use xlink:href="#${source}"/></g></mask>`

const alphaMask = (id: string, source: string) =>
  `<mask id="${id}" mask-type="alpha"><use xlink:href="#${source}"/></mask>`

const layer = (mask: string, name: string) =>
  `<g mask="url(#${mask})"><g class="${name}" style="display: block;">` +
  `<path fill="rgb(1,2,3)" d="M0,0 L5,5z"/></g></g>`

function maskById(svg: Element, id: string): Element {
  const mask = svg.querySelector(`mask[id="${id}"]`)
  if (!mask) throw new Error(`no mask ${id}`)
  return mask
}

describe('makePortableSvg: track mattes', () => {
  it('turns an inverted alpha matte into a white rect with the matte painted black', () => {
    const svg = svgOf(
      `<defs>${matteSource('m')}${invertFilter('f')}${invertedMask('m_2', 'm', 'f')}</defs>` +
        layer('m_2', 'planet'),
    )
    makePortableSvg(svg)

    const mask = maskById(svg, 'm_2')
    expect(mask.hasAttribute('mask-type')).toBe(false)
    const [backdrop, copy] = Array.from(mask.children)
    expect(backdrop.localName).toBe('rect')
    expect(backdrop.getAttribute('fill')).toBe('#ffffff')
    expect(backdrop.hasAttribute('opacity')).toBe(false)
    expect(backdrop.getAttribute('width')).toBe('100')
    expect(copy.querySelector('path')?.getAttribute('fill')).toBe('#000000')
    expect(copy.querySelector('path')?.getAttribute('fill-opacity')).toBe('1')
    expect(copy.getAttribute('id')).toBeNull()

    const markup = serialize(svg)
    expect(markup).not.toContain('<use')
    expect(markup).not.toContain('<filter')
    expect(markup).not.toContain('filter=')
    // The matte layer only lived in defs for the <use>: it is gone with it.
    expect(svg.querySelector('[id="m"]')).toBeNull()
    expect(svg.querySelector('.planet')).not.toBeNull()
  })

  it('turns an alpha matte into a plain mask painted white', () => {
    const svg = svgOf(
      `<defs>${matteSource('m')}${alphaMask('m_1', 'm')}</defs>${layer('m_1', 'earth')}`,
    )
    makePortableSvg(svg)

    const mask = maskById(svg, 'm_1')
    expect(mask.hasAttribute('mask-type')).toBe(false)
    expect(mask.querySelector('path')?.getAttribute('fill')).toBe('#ffffff')
    expect(serialize(svg)).not.toContain('<use')
  })

  it('keeps per-stop gradient opacity through a single-color copy of the gradient', () => {
    const gradient =
      `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="10">` +
      `<stop offset="0%" stop-color="rgb(255,0,0)" stop-opacity="1"/>` +
      `<stop offset="100%" stop-color="rgb(0,0,255)" stop-opacity="0"/></linearGradient>`
    const svg = svgOf(
      `<defs>${gradient}${matteSource('m', 'display: block;', 'fill="url(#g)"')}` +
        `${alphaMask('m_1', 'm')}</defs>${layer('m_1', 'earth')}`,
    )
    makePortableSvg(svg)

    const fill = maskById(svg, 'm_1').querySelector('path')?.getAttribute('fill') ?? ''
    const copyId = /url\(#(.+)\)/.exec(fill)?.[1]
    expect(copyId).toBeTruthy()
    const copy = svg.querySelector(`[id="${copyId}"]`)
    expect(copy?.localName).toBe('linearGradient')
    const stops = Array.from(copy?.querySelectorAll('stop') ?? [])
    expect(stops.map((s) => s.getAttribute('stop-color'))).toEqual(['#ffffff', '#ffffff'])
    expect(stops.map((s) => s.getAttribute('stop-opacity'))).toEqual(['1', '0'])
    expect(copy?.getAttribute('x2')).toBe('10')
  })

  it('drops a layer whose alpha matte is hidden, and shows one whose inverted matte is', () => {
    const svg = svgOf(
      `<defs>${matteSource('a', 'display: none;')}${alphaMask('a_1', 'a')}` +
        `${matteSource('b', 'display: none;')}${invertFilter('f')}${invertedMask('b_2', 'b', 'f')}` +
        `</defs>${layer('a_1', 'gone')}${layer('b_2', 'shown')}`,
    )
    makePortableSvg(svg)

    expect(svg.querySelector('.gone')).toBeNull()
    expect(svg.querySelector('.shown')).not.toBeNull()
    // The inverted matte keeps only its white backdrop: everything shows.
    const mask = maskById(svg, 'b_2')
    expect(mask.querySelectorAll('rect')).toHaveLength(1)
    expect(mask.querySelector('path')).toBeNull()
  })

  it('keeps the browser construct for mattes holding images, without the <use>', () => {
    const source =
      `<g id="m"><g style="display: block;">` +
      `<image width="10" height="10" xlink:href="data:image/png;base64,AAAA"/></g></g>`
    const svg = svgOf(
      `<defs>${source}${invertFilter('f')}${invertedMask('m_2', 'm', 'f')}</defs>` +
        layer('m_2', 'planet'),
    )
    makePortableSvg(svg)

    const mask = maskById(svg, 'm_2')
    expect(mask.getAttribute('mask-type')).toBe('alpha')
    expect(mask.querySelector('image')).not.toBeNull()
    expect(mask.querySelector('use')).toBeNull()
    expect(svg.querySelector('filter[id="f"]')).not.toBeNull()
  })
})

describe('makePortableSvg: clean-up', () => {
  it('removes hidden layers and the defs only they used', () => {
    const svg = svgOf(
      `<defs><linearGradient id="g"><stop/></linearGradient><path d="M0,0"/></defs>` +
        `<g class="hidden" style="display: none;"><path fill="url(#g)" d="M0,0"/></g>` +
        `<g class="shown" style="display: block;"><path fill="red" d="M0,0"/></g>`,
    )
    makePortableSvg(svg)

    expect(svg.querySelector('.hidden')).toBeNull()
    expect(svg.querySelector('.shown')).not.toBeNull()
    expect(svg.querySelector('defs')).toBeNull()
  })

  it('keeps a hidden subtree that holds something referenced elsewhere', () => {
    const svg = svgOf(
      `<g class="hidden" style="display: none;"><linearGradient id="g"><stop/></linearGradient></g>` +
        `<path fill="url(#g)" d="M0,0"/>`,
    )
    makePortableSvg(svg)
    expect(svg.querySelector('.hidden')).not.toBeNull()
  })

  it('makes references local and keeps defs they point to', () => {
    const svg = svgOf(
      `<defs><clipPath id="c"><rect width="1" height="1"/></clipPath></defs>` +
        `<g clip-path="url(https://example.com/editor/#c)"><path d="M0,0"/></g>`,
    )
    makePortableSvg(svg)
    expect(svg.querySelector('g')?.getAttribute('clip-path')).toBe('url(#c)')
    expect(svg.querySelector('clipPath, clippath')).not.toBeNull()
  })

  it('writes links with the xlink prefix, not a generated one', () => {
    // lottie-web: setAttributeNS(xlink, 'href') without a prefix, xmlns:xlink as a plain attribute.
    const doc = document.implementation.createDocument(SVG_NS, 'svg', null)
    const svg = doc.documentElement as unknown as SVGSVGElement
    svg.setAttribute('xmlns:xlink', XLINK_NS)
    const image = doc.createElementNS(SVG_NS, 'image')
    image.setAttributeNS(XLINK_NS, 'href', 'data:image/png;base64,AAAA')
    svg.appendChild(image)
    makePortableSvg(svg)

    const markup = serialize(svg)
    expect(markup).toContain('xlink:href="data:image/png;base64,AAAA"')
    expect(markup).not.toMatch(/\bns\d+:/)
    expect(markup.match(/xmlns:xlink=/g)).toHaveLength(1)
  })
})
