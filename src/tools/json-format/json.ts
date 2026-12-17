export type Indent = '2' | '4' | 'tab'

export type FormatResult =
  | { ok: true; output: string; stats: { keys: number; depth: number } }
  | { ok: false; message: string; line: number; column: number }

/** Pretty-prints (or minifies) JSON. On invalid input, says where the problem is in plain words. */
export function formatJson(
  text: string,
  opts: { indent: Indent | 'minify'; sortKeys: boolean },
): FormatResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (e) {
    return describeError(text, e instanceof Error ? e.message : String(e))
  }
  if (opts.sortKeys) value = sortDeep(value)
  const space = opts.indent === 'minify' ? undefined : opts.indent === 'tab' ? '\t' : Number(opts.indent)
  return { ok: true, output: JSON.stringify(value, null, space), stats: measure(value) }
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep)
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.keys(v)
        .sort((a, b) => a.localeCompare(b))
        .map((k) => [k, sortDeep((v as Record<string, unknown>)[k])]),
    )
  }
  return v
}

function measure(v: unknown, depth = 0): { keys: number; depth: number } {
  if (Array.isArray(v) || (v && typeof v === 'object')) {
    const children = Array.isArray(v) ? v : Object.values(v as object)
    let keys = Array.isArray(v) ? 0 : children.length
    let max = depth + 1
    for (const c of children) {
      const m = measure(c, depth + 1)
      keys += m.keys
      max = Math.max(max, m.depth)
    }
    return { keys, depth: max }
  }
  return { keys: 0, depth }
}

/** Turns the browser's parse error into a line, column and a friendlier message. */
export function describeError(text: string, raw: string): FormatResult & { ok: false } {
  if (!text.trim()) return { ok: false, message: 'Paste some JSON to get started.', line: 1, column: 1 }
  let pos: number | null = null
  const lc = /line (\d+) column (\d+)/i.exec(raw)
  if (lc) {
    const [line, column] = [Number(lc[1]), Number(lc[2])]
    return { ok: false, message: friendly(raw, text, offsetOf(text, line, column)), line, column }
  }
  const p = /position (\d+)/i.exec(raw)
  if (p) pos = Number(p[1])
  else if (/unexpected end/i.test(raw)) pos = text.length
  if (pos === null) return { ok: false, message: raw, line: 1, column: 1 }
  const before = text.slice(0, pos)
  const line = before.split('\n').length
  const column = pos - before.lastIndexOf('\n')
  return { ok: false, message: friendly(raw, text, pos), line, column }
}

function offsetOf(text: string, line: number, column: number) {
  const lines = text.split('\n')
  return lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + column - 1
}

function friendly(raw: string, text: string, pos: number): string {
  const ch = text[pos]
  const prev = text.slice(0, pos).trimEnd().at(-1)
  if (pos >= text.length || /unexpected end/i.test(raw))
    return 'The JSON ends too soon: a bracket or quote is probably missing.'
  if ((ch === '}' || ch === ']') && prev === ',')
    return 'Trailing comma: JSON doesn’t allow a comma before a closing bracket.'
  if (ch === "'") return 'JSON needs double quotes ("), not single quotes.'
  if (prev === '{' || prev === ',') {
    if (ch && /[A-Za-z_$]/.test(ch)) return 'Property names need double quotes, like "name".'
  }
  if (ch === '/') return 'Comments aren’t allowed in JSON.'
  return `Unexpected ${ch === undefined ? 'end' : `“${ch}”`} here.`
}
