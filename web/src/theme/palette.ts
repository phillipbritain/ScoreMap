/** Runtime color helpers for hex colors: contrast checking and sRGB mixing. */

type Rgb = [number, number, number]

/** Whether a value is a #rrggbb hex color. */
export const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/** A #rrggbb color's sRGB channels, from 0 to 1. */
function hexToRgb(hex: string): Rgb {
  if (!isHexColor(hex)) throw new Error(`"${hex}" isn't a #rrggbb color`)
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb
}

function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

/**
 * How far apart two #rrggbb colors stand in lightness, as WCAG's contrast ratio: from 1 (the same) to
 * 21 (black and white).
 */
export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * The color of text written on a color: whichever of a light and a dark text color stands out
 * from it more, so text stays readable whatever the color. The light one where any of them isn't
 * #rrggbb, as their contrast can't then be measured.
 */
export function textOn(color: string, light: string, dark: string): string {
  if (![color, light, dark].every(isHexColor)) return light
  return contrastRatio(color, dark) > contrastRatio(color, light) ? dark : light
}

/**
 * Two #rrggbb colors mixed, `amount` of the second (0 to 1) into the first, as CSS's
 * `color-mix(in srgb, …)` mixes them.
 */
export function mixColors(first: string, second: string, amount: number): string {
  const [a, b] = [hexToRgb(first), hexToRgb(second)]
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * amount) as Rgb)
}

/** WCAG's relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
