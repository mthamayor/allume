import { describe, expect, it } from 'vitest'
import { formatJson } from './json'

const fmt = (text: string, indent: '2' | '4' | 'tab' | 'minify' = '2', sortKeys = false) =>
  formatJson(text, { indent, sortKeys })

describe('formatJson', () => {
  it('pretty-prints and minifies', () => {
    expect(fmt('{"a":1,"b":[1,2]}')).toMatchObject({
      ok: true,
      output: '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}',
    })
    expect(fmt('{ "a" : 1 }', 'minify')).toMatchObject({ output: '{"a":1}' })
    expect(fmt('{"a":1}', 'tab')).toMatchObject({ output: '{\n\t"a": 1\n}' })
  })

  it('sorts keys at every level', () => {
    const r = fmt('{"b":{"z":1,"a":2},"a":[{"d":1,"c":2}]}', 'minify', true)
    expect(r).toMatchObject({ output: '{"a":[{"c":2,"d":1}],"b":{"a":2,"z":1}}' })
  })

  it('counts keys and depth', () => {
    expect(fmt('{"a":{"b":{"c":1}},"d":[1,{"e":2}]}')).toMatchObject({ stats: { keys: 5, depth: 3 } })
  })

  it('points at errors with a line, column and plain explanation', () => {
    const trailing = fmt('{\n  "a": 1,\n}')
    expect(trailing).toMatchObject({ ok: false, line: 3, column: 1 })
    expect(trailing.ok === false && trailing.message).toMatch(/Trailing comma/)

    const single = fmt("{'a': 1}")
    expect(single.ok === false && single.message).toMatch(/double quotes/)

    const unquoted = fmt('{a: 1}')
    expect(unquoted.ok === false && unquoted.message).toMatch(/Property names need double quotes/)

    const cut = fmt('{"a": [1, 2')
    expect(cut.ok === false && cut.message).toMatch(/ends too soon/)
  })

  it('asks for input when empty', () => {
    expect(fmt('   ')).toMatchObject({ ok: false, message: 'Paste some JSON to get started.' })
  })
})
