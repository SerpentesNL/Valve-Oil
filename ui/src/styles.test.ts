import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : /\.(css|tsx?)$/.test(name) ? [join(dir, name)] : []))
const all = files(join(__dirname))
const text = (f: string) => readFileSync(f, 'utf8')

describe('stylesheets', () => {
  it('use only CSS variables something defines, unless they give a fallback', () => {
    const defined = new Set(all.flatMap((f) => [...text(f).matchAll(/(--[\w-]+)\s*:|['"](--[\w-]+)['"]/g)].map((m) => m[1] ?? m[2])))
    const missing = all
      .filter((f) => f.endsWith('.css'))
      .flatMap((f) => [...text(f).matchAll(/var\((--[\w-]+)\s*\)/g)].map((m) => m[1]).filter((v) => !defined.has(v)).map((v) => `${f}: ${v}`))
    expect(missing).toEqual([])
  })
})
