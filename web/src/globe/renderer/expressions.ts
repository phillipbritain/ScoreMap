// The few MapLibre style expressions the globe's style and game layers use, evaluated directly:
// get, has, !, ==, !=, all, any, match, case, coalesce, to-string, boolean, feature-state, zoom,
// interpolate (linear and exponential), *, /, + and -. Anything else throws, so a new one shows up at once.

export interface ExpressionContext {
  zoom: number
  properties: Record<string, unknown>
  state: Record<string, unknown>
}

const operators = new Set(['get', 'has', 'feature-state', 'zoom', 'literal', '!', '==', '!=', '>=', '<=', '>', '<', 'all', 'any', 'to-string', 'boolean', 'coalesce', 'case', 'match', '*', '/', '+', '-', 'interpolate'])

const noProperties: Record<string, unknown> = {}

/** Whether a feature passes a layer's filter: every feature, with none. */
export function passes(filter: unknown, context: ExpressionContext): boolean {
  return filter === undefined || !!evaluate(filter, context)
}

/** Evaluates a style value: a constant, or an expression for this zoom and feature. */
export function evaluate(value: unknown, context: ExpressionContext): unknown {
  if (!Array.isArray(value)) return value
  // An array that isn't an expression (text-font's font names, say) is a value.
  if (value.length === 0 || typeof value[0] !== 'string' || !operators.has(value[0])) return value
  const [op, ...args] = value as [string, ...unknown[]]
  const at = (i: number) => evaluate(args[i], context)
  switch (op) {
    case 'get':
      return (context.properties ?? noProperties)[at(0) as string] ?? null
    case 'has':
      return (at(0) as string) in (context.properties ?? noProperties)
    case 'feature-state':
      return context.state[at(0) as string] ?? null
    case 'zoom':
      return context.zoom
    case 'literal':
      return args[0]
    case '!':
      return !at(0)
    case '==':
      return at(0) === at(1)
    case '!=':
      return at(0) !== at(1)
    case '>=':
      return (at(0) as number) >= (at(1) as number)
    case '<=':
      return (at(0) as number) <= (at(1) as number)
    case '>':
      return (at(0) as number) > (at(1) as number)
    case '<':
      return (at(0) as number) < (at(1) as number)
    case 'all':
      return args.every((_, i) => at(i))
    case 'any':
      return args.some((_, i) => at(i))
    case 'to-string': {
      const v = at(0)
      return v === null ? '' : String(v)
    }
    case 'boolean': {
      const v = at(0)
      return typeof v === 'boolean' ? v : (at(1) ?? false)
    }
    case 'coalesce': {
      for (let i = 0; i < args.length; i++) {
        const v = at(i)
        if (v !== null && v !== undefined) return v
      }
      return null
    }
    case 'case': {
      for (let i = 0; i + 1 < args.length; i += 2) if (at(i)) return at(i + 1)
      return at(args.length - 1)
    }
    case 'match': {
      const input = at(0)
      for (let i = 1; i + 1 < args.length; i += 2) {
        const label = args[i]
        if (Array.isArray(label) ? label.includes(input) : label === input) return at(i + 1)
      }
      return at(args.length - 1)
    }
    case '*':
      return args.reduce<number>((product, _, i) => product * (at(i) as number), 1)
    case '/':
      return (at(0) as number) / (at(1) as number)
    case '+':
      return args.reduce<number>((sum, _, i) => sum + (at(i) as number), 0)
    case '-':
      return args.length === 1 ? -(at(0) as number) : (at(0) as number) - (at(1) as number)
    case 'interpolate': {
      const [kind, input] = [args[0] as unknown[], at(1) as number]
      const base = kind[0] === 'exponential' ? (kind[1] as number) : 1
      const stops: [number, unknown][] = []
      for (let i = 2; i + 1 < args.length; i += 2) stops.push([args[i] as number, at(i + 1)])
      if (input <= stops[0][0]) return stops[0][1]
      for (let i = 1; i < stops.length; i++) {
        const [z0, v0] = stops[i - 1]
        const [z1, v1] = stops[i]
        if (input > z1) continue
        const t = base === 1 ? (input - z0) / (z1 - z0) : (base ** (input - z0) - 1) / (base ** (z1 - z0) - 1)
        if (typeof v0 === 'number' && typeof v1 === 'number') return v0 + (v1 - v0) * t
        return t < 0.5 ? v0 : v1
      }
      return stops[stops.length - 1][1]
    }
    default:
      throw new Error(`Globe renderer: style expression '${op}' isn't supported`)
  }
}

/** Whether an expression reads the feature or its state (else it's the same for every feature at a zoom). */
export function isFeatureDependent(value: unknown): boolean {
  if (!Array.isArray(value)) return false
  if (value[0] === 'get' || value[0] === 'has' || value[0] === 'feature-state') return true
  return value.some(isFeatureDependent)
}

const colors = new Map<string, readonly [number, number, number, number]>()
let colorContext: CanvasRenderingContext2D | null = null

/** A CSS color as premultiplied-ready RGBA floats (0 to 1), as the page reads it. */
export function rgba(color: unknown): readonly [number, number, number, number] {
  const key = String(color ?? 'transparent')
  const known = colors.get(key)
  if (known) return known
  colorContext ??= document.createElement('canvas').getContext('2d')!
  colorContext.fillStyle = '#000'
  colorContext.fillStyle = key
  const read = String(colorContext.fillStyle)
  let parsed: [number, number, number, number]
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(read)
  if (hex) parsed = [parseInt(hex[1], 16) / 255, parseInt(hex[2], 16) / 255, parseInt(hex[3], 16) / 255, 1]
  else {
    const [r = 0, g = 0, b = 0, a = 1] = (read.match(/[\d.]+/g) ?? []).map(Number)
    parsed = [r / 255, g / 255, b / 255, a]
  }
  if (key === 'transparent') parsed = [0, 0, 0, 0]
  colors.set(key, parsed)
  return parsed
}
