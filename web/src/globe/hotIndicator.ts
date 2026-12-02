import type { HotIndicatorHalo, HotIndicatorSpectrum, Theme } from '../theme/tokens'

/**
 * The hot indicator's halo around a small pin or card cluster, drawn by the gathering layer's shader
 * (see gatheringLayer): a soft breathing aura in the spectrum's colors, with no hard ring, its colors
 * shifting smoothly. A glow fades out from behind the middle to the halo's size beyond `reach`, and
 * two lobes circle inside it, so it never looks flat. It's drawn as a 2D canvas would draw it, with
 * radial gradients whose stops blend unpremultiplied, as a canvas's do (this was once a canvas image).
 */

// Smooth breathing aura: 120 frames, 50 ms apart, once through the spectrum in 6 s.
export const hotIndicatorFrameMs = 50
const frames = 120

/** The spectrum's colors in the order the halo shifts through them, back round to the first. */
const spectrumOrder = ['pink', 'yellow', 'aqua', 'blue', 'violet'] as const satisfies readonly (keyof HotIndicatorSpectrum)[]

/** The spectrum's colors, in the order the halo shifts through them. */
export function hotIndicatorSpectrum(theme: Theme): string[] {
  const { spectrum } = theme.scoreCard.hotIndicator
  return spectrumOrder.map((hue) => spectrum[hue])
}

/**
 * Where every halo is in its animation now: how far round the spectrum (0 to 1, a step each frame),
 * and how bright it breathes. Still, at the start, with reduced motion.
 */
export function hotIndicatorPhase(now: number, reducedMotion: boolean): { turn: number; breathe: number } {
  if (reducedMotion) return { turn: 0, breathe: 1 }
  const turn = (Math.floor(now / hotIndicatorFrameMs) % frames) / frames
  return { turn, breathe: 0.85 + 0.15 * Math.sin(turn * 2 * Math.PI * 2) }
}

/** How far from the middle a halo around something reaching `reach` can draw: its glow, or its lobes. */
export function hotIndicatorExtent(reach: number, { size }: HotIndicatorHalo): number {
  const radius = reach + size
  return Math.max(radius, reach * orbitShare + radius * lobeShare)
}

// How far the lobes' middles circle from the halo's, as a share of its reach, and how far each lobe
// reaches, as a share of the halo's radius.
const orbitShare = 0.48
const lobeShare = 0.72

/**
 * The halo's color at `p` pixels from its middle, premultiplied, for a halo of `halo.x` opacity around
 * something reaching `halo.y`, `halo.z` beyond it, `turn` round the spectrum and breathing at
 * `breathe`. `u_spectrum` holds the spectrum's colors, 0 to 255, in order.
 */
export const hotIndicatorGlsl = `
uniform vec3 u_spectrum[5];

// The spectrum's color this far round it (0 to 1, wrapping), blended between its neighbors and
// rounded, as a CSS color.
vec3 spectrumAt(float turn) {
  float at = fract(turn) * 5.0;
  int from = int(floor(at));
  vec3 blended = mix(u_spectrum[from], u_spectrum[(from + 1) % 5], at - floor(at));
  return floor(blended + 0.5) / 255.0;
}

// A canvas gradient's color at t, between its stops at 'from' and 'to', blended unpremultiplied.
vec4 between(float t, float from, vec4 a, float to, vec4 b) {
  return mix(a, b, clamp((t - from) / (to - from), 0.0, 1.0));
}

vec4 over(vec4 top, vec4 under) {
  return top + under * (1.0 - top.a);
}

vec4 premultiply(vec4 color, float alpha) {
  float a = color.a * alpha;
  return vec4(color.rgb * a, a);
}

vec4 hotIndicator(vec2 p, vec3 halo, float turn, float breathe) {
  float opacity = halo.x;
  float reach = halo.y;
  float radius = reach + halo.z;
  float d = length(p);
  vec4 color = vec4(0.0);
  if (d <= radius) {
    float inner = max(0.5, reach * 0.55);
    float t = max(0.0, (d - inner) / (radius - inner));
    vec4 first = vec4(spectrumAt(turn), 0.92);
    vec4 second = vec4(spectrumAt(turn + 0.26), 0.55);
    vec4 third = vec4(spectrumAt(turn + 0.56), 0.22);
    vec4 glow = t < 0.42 ? between(t, 0.0, first, 0.42, second) : t < 0.75 ? between(t, 0.42, second, 0.75, third) : between(t, 0.75, third, 1.0, vec4(0.0));
    color = premultiply(glow, opacity * breathe);
  }
  float orbit = reach * ${orbitShare};
  float lobeRadius = radius * ${lobeShare};
  for (int i = 0; i < 2; i++) {
    float angle = i == 0 ? 0.0 : 0.5;
    float shift = i == 0 ? 0.11 : 0.51;
    vec2 middle = vec2(cos((turn + angle) * 6.283185307), sin((turn + angle) * 6.283185307)) * orbit;
    float dl = length(p - middle);
    if (dl > lobeRadius) continue;
    float t = dl / lobeRadius;
    vec4 first = vec4(spectrumAt(turn + shift), 0.5);
    vec4 second = vec4(spectrumAt(turn + shift + 0.125), 0.16);
    vec4 lobe = t < 0.55 ? between(t, 0.0, first, 0.55, second) : between(t, 0.55, second, 1.0, vec4(0.0));
    color = over(premultiply(lobe, opacity * 0.7 * breathe), color);
  }
  return color;
}
`
