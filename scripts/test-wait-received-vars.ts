/**
 * 受け取ったデータを入れるシステム変数（公式マニュアルの waitln ／ waitregex ／ waitn）
 * - waitln ／ waitregex は受け取った行を、waitn は受け取ったデータを inputstr に入れる
 * - waitregex の matchstr と groupmatchstr1～9 は、正規表現に一致した文字列で、実行時に決まる
 * 以前は inputstr を変えず（空の文字列のまま）、waitregex の matchstr を書いた正規表現そのものにしていた
 */
import assert from 'node:assert/strict'
import { evaluateTTL } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'

const CASES: Array<{ name: string; source: string; sends: string[] }> = [
  { name: 'waitln の inputstr', source: `waitln '#'\nsendln inputstr\n`, sends: ['〈受信行〉'] },
  {
    name: 'waitregex の inputstr・matchstr・groupmatchstr1',
    source: `waitregex 'host(\\d+)'\nsendln inputstr\nsendln matchstr\nsendln groupmatchstr1\n`,
    sends: ['〈受信行〉', '（正規表現マッチ）', '（正規表現マッチ）'],
  },
  { name: 'waitn の inputstr', source: `waitn 3\nsendln inputstr\n`, sends: ['〈受信データ〉'] },
  // wait の matchstr はこれまでどおり（待った文字列）
  { name: 'wait', source: `wait 'x'\nsendln matchstr\n`, sends: ['x'] },
]

for (const testCase of CASES) {
  const evaluated = evaluateTTL(testCase.source).sendEntries.map((entry) => entry.payload)
  assert.deepEqual(evaluated, testCase.sends, `送信データ: ${testCase.name}`)

  const state = await runDryRun({ source: testCase.source, dialogAdapter: createMockDialogAdapter([]) })
  const dryRunSends = state.events.filter((event) => event.kind === 'send').map((event) => event.payload)
  assert.deepEqual(dryRunSends, testCase.sends, `ドライラン: ${testCase.name}`)
}

// 受け取った行の長さは決まらない（以前は空の文字列として 0 と送っていた）
const len = evaluateTTL(`waitln '#'\nstrlen inputstr\nint2str s result\nsendln s\n`).sendEntries
assert.ok(!/^\d+$/.test(len[0]!.payload), `strlen inputstr: ${len[0]!.payload}`)

console.log('wait-received-vars: ok')
