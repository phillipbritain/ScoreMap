import { theme, type Theme } from './tokens'

type DeepMutable<T> = T extends readonly unknown[]
  ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
  : T extends object
    ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
    : T

/** For tests: a copy of the built-in theme with these changes applied. */
export function themeWith(change: (draft: DeepMutable<Theme>) => void = () => {}): Theme {
  const draft = structuredClone(theme) as DeepMutable<Theme>
  change(draft)
  return draft
}
