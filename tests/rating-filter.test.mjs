import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source=await readFile(new URL('../src/rating-filter.ts',import.meta.url),'utf8')
const module={exports:{}}
new Function('module','exports',ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(module,module.exports)
const { ratingOk } = module.exports

test('minimum rating filter', () => {
  const pick = min => [null, 0.5, 3, 4.5, 5].filter(r => ratingOk(r, min))
  assert.deepEqual(pick('all'), [null, 0.5, 3, 4.5, 5])
  assert.deepEqual(pick('rated'), [0.5, 3, 4.5, 5])
  assert.deepEqual(pick('none'), [null])
  assert.deepEqual(pick('3'), [3, 4.5, 5])
  assert.deepEqual(pick('4.5'), [4.5, 5])
  assert.deepEqual(pick('5'), [5])
})
