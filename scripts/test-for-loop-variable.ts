/**
 * for の本体でループの変数を書き換えたとき（公式マニュアルの for, next:
 * next の行で変数が <last> の値になっていれば終え、そうでなければ 1 増やす（減らす））。
 * break が無かった頃のマクロは、i = <last> でループを抜けていた。以前はこの書き換えを無視して最後まで回していた
 */
import assert from 'node:assert/strict'
import { evaluateTTL } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'

const CASES: Array<{ name: string; source: string; sends: string[] }> = [
  {
    name: 'i = <last> で抜ける',
    source: `for i 1 10\n  int2str s i\n  sendln s\n  if i = 3 then\n    i = 10\n  endif\nnext\nint2str s i\nsendln s\nend\n`,
    sends: ['1', '2', '3', '10'],
  },
  {
    name: '書き換えた値の次から続ける',
    source: `for i 1 5\n  int2str s i\n  sendln s\n  if i = 2 then\n    i = 3\n  endif\nnext\nend\n`,
    sends: ['1', '2', '4', '5'],
  },
  {
    name: '減らすループ',
    source: `for i 5 1\n  int2str s i\n  sendln s\n  if i = 4 then\n    i = 1\n  endif\nnext\nend\n`,
    sends: ['5', '4'],
  },
  {
    name: 'continue のあとも書き換えを見る',
    source: `for i 1 5\n  int2str s i\n  sendln s\n  if i = 2 then\n    i = 5\n    continue\n  endif\nnext\nend\n`,
    sends: ['1', '2'],
  },
]

for (const testCase of CASES) {
  assert.deepEqual(evaluateTTL(testCase.source).sendEntries.map((e) => e.payload), testCase.sends, `送信データ: ${testCase.name}`)
  const state = await runDryRun({ source: testCase.source, dialogAdapter: createMockDialogAdapter([]) })
  assert.deepEqual(
    state.events.filter((e) => e.kind === 'send').map((e) => e.payload),
    testCase.sends,
    `ドライラン: ${testCase.name}`,
  )
}

// 送信データの「n/合計」の合計は、実際に回った回数にする
const counted = evaluateTTL(CASES[1]!.source).sendEntries.map((e) => `${e.loopInfo?.value}(${e.loopInfo?.index}/${e.loopInfo?.total})`)
assert.deepEqual(counted, ['1(1/4)', '2(2/4)', '4(3/4)', '5(4/4)'])

console.log('for-loop-variable: ok')
