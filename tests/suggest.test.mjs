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
    { tags: ['a', '無修正'], fc2: { seller: { name: 'S' }, actors: [{ name: 'X' }] } },
    { tags: ['A ', '無修正', '巨乳'], fc2: {}, meta: { maker: 'S', actors: ['X', 'Y'], label: 'L' } },
    { fc2: { hold: true } },
    { tags: ['無修正'] },
  ])
  assert.deepEqual(s.tags, s.fTags, '태그 칸 하나: 사용자 태그와 출처 태그를 같은 목록으로')
  // 개수가 같으면 이름 순(언어 설정마다 순서가 달라 시험은 개수가 겹치지 않게)
  assert.deepEqual(s.fTags.map(x => [x.name, x.n]), [['無修正', 3], ['a', 2], ['巨乳', 1]])
  assert.deepEqual(s.sellers, [{ name: 'S', n: 2 }])
  assert.deepEqual(s.actors.map(x => x.name), ['X', 'Y'])
  assert.deepEqual(s.labels, [{ name: 'L', n: 1 }])
})
