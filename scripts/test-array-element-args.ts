/**
 * コマンドの引数に書いた配列の要素（a[2]、lines[i]）
 * 以前は、要素が 4 トークンになるため引数の位置がずれ、出力の変数を「未定義」と警告したり、
 * 送信データで strcopy などの結果が出なかったりした
 */
import assert from 'node:assert/strict'
import { analyzeTTL } from '../src/ttl/analyzer.ts'
import { evaluateTTL } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'

const source = `strdim a 3
a[2] = 'xyz'
strcopy a[2] 2 1 s
sendln s
strlen a[2]
int2str t result
sendln t
strconcat a[2] 'Q'
sendln a[2]
i = 1
int2str a[i] 42
sendln a[1]
strcopy 'hello' 1 2 a[0]
sendln a[0]
end
`
const expected = ['y', '3', 'xyzQ', '42', 'he']

assert.deepEqual(evaluateTTL(source).sendEntries.map((entry) => entry.payload), expected, '送信データ')

const state = await runDryRun({ source, dialogAdapter: createMockDialogAdapter([]) })
assert.deepEqual(
  state.events.filter((event) => event.kind === 'send').map((event) => event.payload),
  expected,
  'ドライラン',
)

// 出力の変数を未定義と警告せず、配列へ出力しても配列の型を誤りとしない
const diagnostics = analyzeTTL(`${source.replace('end\n', '')}fileopen fh 'hosts.txt' 0\nfilereadln fh a[2]\nfileclose fh\n`).diagnostics
assert.deepEqual(
  diagnostics.filter((d) => d.severity !== 'info').map((d) => `L${d.line} ${d.message}`),
  [],
  '診断',
)

// 一時的な変数が、後ろの行の変数に残らない
const env = evaluateTTL(source).afterLine.get(14)!
assert.ok(![...env.keys()].some((name) => name.startsWith('_ae')), [...env.keys()].join(','))

console.log('array-element-args: ok')
