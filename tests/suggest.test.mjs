import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source=await readFile(new URL('../src/suggest.ts',import.meta.url),'utf8')
const module={exports:{}}
new Function('module','exports',ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(module,module.exports)
const { buildSuggest } = module.exports

test('자동완성 목록: 합치고 많이 쓰인 순', () => {
  const s = buildSuggest([
    { tags: ['a'], fc2: { tags: ['無修正', '素人'], seller: { name: 'S' }, actors: [{ name: 'X' }] } },
    { tags: ['A '], fc2: { tags: ['無修正'] }, meta: { genres: ['巨乳'], maker: 'S', actors: ['X', 'Y'], label: 'L' } },
    { fc2: { hold: true, tags: ['무시'] } },
  ])
  assert.deepEqual(s.tags, [{ name: 'a', n: 2 }])
  assert.deepEqual(s.fTags.map(x => [x.name, x.n]), [['無修正', 2], ['巨乳', 1], ['素人', 1]])
  assert.deepEqual(s.sellers, [{ name: 'S', n: 2 }])
  assert.deepEqual(s.actors.map(x => x.name), ['X', 'Y'])
  assert.deepEqual(s.labels, [{ name: 'L', n: 1 }])
})
