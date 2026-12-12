/**
 * A font for text on the globe: the page's own Open Sans (ADR-0041), which the globe renderer draws itself,
 * as the globe's style names no font server.
 */
export interface GlobeFont {
  /**
   * The name a layer gives the renderer for it, such as "Open Sans Variable Bold": the renderer reads the
   * weight from its last word and draws with the first family the page has (see textFont).
   */
  name: string
  /** Its CSS family, weight and style, as the page has it, for drawing and measuring its text. */
  family: string
  weight: number
  style: 'normal' | 'italic'
}

/** The page's Open Sans, bundled with the app (main.tsx), whose one variable font has every weight. */
const openSans = 'Open Sans Variable'

const font = (variant: string, weight: number): GlobeFont => ({ name: `${openSans} ${variant}`, family: openSans, weight, style: 'normal' })

export const openSansRegular = font('Regular', 400)
export const openSansBold = font('Bold', 700)

/** The globe's fonts, by name. */
export const globeFonts: ReadonlyMap<string, GlobeFont> = new Map([openSansRegular, openSansBold].map((face) => [face.name, face]))

/**
 * A symbol layer's text-font for this font: its name, which the renderer reads the weight from but no
 * family on the page matches, then the family it's drawn in.
 */
export function textFont(font: GlobeFont): string[] {
  return [font.name, font.family]
}
