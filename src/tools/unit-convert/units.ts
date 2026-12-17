/** Unit conversion: each unit is defined by how many base units it is (temperature has its own formulas). */

export interface Unit {
  id: string
  name: string
  symbol: string
  /** Value of one of this unit in the kind's base unit. */
  factor?: number
  toBase?: (v: number) => number
  fromBase?: (v: number) => number
}

export interface Kind {
  id: string
  name: string
  units: Unit[]
  /** Unit selected by default. */
  defaultUnit: string
}

const u = (id: string, name: string, symbol: string, factor: number): Unit => ({ id, name, symbol, factor })

export const KINDS: Kind[] = [
  {
    id: 'length',
    name: 'Length',
    defaultUnit: 'm',
    units: [
      u('mm', 'Millimetres', 'mm', 0.001),
      u('cm', 'Centimetres', 'cm', 0.01),
      u('m', 'Metres', 'm', 1),
      u('km', 'Kilometres', 'km', 1000),
      u('in', 'Inches', 'in', 0.0254),
      u('ft', 'Feet', 'ft', 0.3048),
      u('yd', 'Yards', 'yd', 0.9144),
      u('mi', 'Miles', 'mi', 1609.344),
      u('nmi', 'Nautical miles', 'nmi', 1852),
    ],
  },
  {
    id: 'area',
    name: 'Area',
    defaultUnit: 'm2',
    units: [
      u('m2', 'Square metres', 'm²', 1),
      u('ft2', 'Square feet', 'ft²', 0.09290304),
      u('yd2', 'Square yards', 'yd²', 0.83612736),
      u('ac', 'Acres', 'ac', 4046.8564224),
      u('ha', 'Hectares', 'ha', 10_000),
      u('km2', 'Square kilometres', 'km²', 1_000_000),
      u('mi2', 'Square miles', 'mi²', 2_589_988.110336),
    ],
  },
  {
    id: 'weight',
    name: 'Weight',
    defaultUnit: 'kg',
    units: [
      u('mg', 'Milligrams', 'mg', 1e-6),
      u('g', 'Grams', 'g', 0.001),
      u('kg', 'Kilograms', 'kg', 1),
      u('t', 'Tonnes', 't', 1000),
      u('oz', 'Ounces', 'oz', 0.028349523125),
      u('lb', 'Pounds', 'lb', 0.45359237),
      u('st', 'Stone', 'st', 6.35029318),
    ],
  },
  {
    id: 'volume',
    name: 'Volume',
    defaultUnit: 'l',
    units: [
      u('ml', 'Millilitres', 'ml', 0.001),
      u('l', 'Litres', 'l', 1),
      u('m3', 'Cubic metres', 'm³', 1000),
      u('tsp', 'Teaspoons (US)', 'tsp', 0.00492892159375),
      u('tbsp', 'Tablespoons (US)', 'tbsp', 0.01478676478125),
      u('cup', 'Cups (US)', 'cup', 0.2365882365),
      u('floz', 'Fluid ounces (US)', 'fl oz', 0.0295735295625),
      u('gal', 'Gallons (US)', 'gal', 3.785411784),
      u('ukgal', 'Gallons (UK)', 'UK gal', 4.54609),
    ],
  },
  {
    id: 'temperature',
    name: 'Temperature',
    defaultUnit: 'c',
    units: [
      { id: 'c', name: 'Celsius', symbol: '°C', toBase: (v) => v, fromBase: (v) => v },
      {
        id: 'f',
        name: 'Fahrenheit',
        symbol: '°F',
        toBase: (v) => ((v - 32) * 5) / 9,
        fromBase: (v) => (v * 9) / 5 + 32,
      },
      { id: 'k', name: 'Kelvin', symbol: 'K', toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
    ],
  },
  {
    id: 'speed',
    name: 'Speed',
    defaultUnit: 'kmh',
    units: [
      u('ms', 'Metres per second', 'm/s', 1),
      u('kmh', 'Kilometres per hour', 'km/h', 1000 / 3600),
      u('mph', 'Miles per hour', 'mph', 0.44704),
      u('kn', 'Knots', 'kn', 1852 / 3600),
      u('fts', 'Feet per second', 'ft/s', 0.3048),
    ],
  },
  {
    id: 'data',
    name: 'Data',
    defaultUnit: 'mb',
    units: [
      u('b', 'Bytes', 'B', 1),
      u('kb', 'Kilobytes', 'KB', 1e3),
      u('mb', 'Megabytes', 'MB', 1e6),
      u('gb', 'Gigabytes', 'GB', 1e9),
      u('tb', 'Terabytes', 'TB', 1e12),
      u('kib', 'Kibibytes', 'KiB', 1024),
      u('mib', 'Mebibytes', 'MiB', 1024 ** 2),
      u('gib', 'Gibibytes', 'GiB', 1024 ** 3),
      u('bit', 'Bits', 'bit', 1 / 8),
      u('mbit', 'Megabits', 'Mbit', 1e6 / 8),
    ],
  },
  {
    id: 'time',
    name: 'Time',
    defaultUnit: 'h',
    units: [
      u('ms', 'Milliseconds', 'ms', 0.001),
      u('s', 'Seconds', 's', 1),
      u('min', 'Minutes', 'min', 60),
      u('h', 'Hours', 'h', 3600),
      u('d', 'Days', 'd', 86_400),
      u('wk', 'Weeks', 'wk', 604_800),
      u('yr', 'Years (365.25 days)', 'yr', 31_557_600),
    ],
  },
]

export const getKind = (id: string) => KINDS.find((k) => k.id === id) ?? KINDS[0]!

export function convert(value: number, from: Unit, to: Unit): number {
  const base = from.toBase ? from.toBase(value) : value * from.factor!
  return to.fromBase ? to.fromBase(base) : base / to.factor!
}

/**
 * Readable result: up to 6 significant figures, no float noise ("0.30000000000000004" → "0.3"), thousands
 * separators, and scientific notation only for extreme values.
 */
export function formatValue(v: number): string {
  if (!Number.isFinite(v)) return '–'
  if (v === 0) return '0'
  const abs = Math.abs(v)
  if (abs >= 1e15 || abs < 1e-6) return v.toExponential(4).replace(/\.?0+e/, 'e')
  const rounded = Number(v.toPrecision(6))
  return rounded.toLocaleString('en-GB', { maximumFractionDigits: 10 })
}

/** Accepts "1,234.5", " 12 ", "-3", "1e3". Returns null when it isn't a number. */
export function parseValue(text: string): number | null {
  const t = text.replace(/[,\s_]/g, '')
  if (!t || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null
  return Number(t)
}
