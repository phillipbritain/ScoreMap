/** Runtime helpers for #rrggbb hex colors. */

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

/**
 * Two #rrggbb colors mixed, `amount` of the second (0 to 1) into the first, as CSS's
 * `color-mix(in srgb, …)` mixes them.
 */
export function mixColors(first: string, second: string, amount: number): string {
  const [a, b] = [hexToRgb(first), hexToRgb(second)]
  return rgbToHex(a.map((v, i) => v + (b[i] - v) * amount) as Rgb)
}
