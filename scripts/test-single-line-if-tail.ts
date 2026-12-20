/**
 * 単行 if（`if <式> <文>`）の後ろの文
 * 公式マニュアルの if, then, elseif, else, endif は、Format 1 の例に `if result A=0` を挙げている。
 * 以前は後ろの代入と、変数に値を入れるコマンド（int2str など）と、return を実行していなかった。
 * 代入は if の行と読めず、後ろの行をすべて if のブロックの中として読んでいた
 */
import assert from 'node:assert/strict'
import { evaluateTTL } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'
import { analyzeTTL } from '../src/ttl/analyzer.ts'
import { findSingleLineIfTailStart } from '../src/ttl/subroutine.ts'
import { tokenizeLine } from '../src/ttl/tokenize.ts'

const CASES: Array<{ name: string; source: string; sends: string[] }> = [
  {
    name: '代入（マニュアルの例）',
    source: `result = 1\nif result A=0\nint2str s A\nsendln s\nsendln 'y'\n`,
    sends: ['0', 'y'],
  },
  {
    name: '条件が偽の代入',
    source: `A = 5\nif 0 A=0\nint2str s A\nsendln s\n`,
    sends: ['5'],
  },
  {
    name: '比較の条件と代入',
    source: `a = 1\nif a = 1 b = 2\nint2str s b\nsendln s\n`,
    sends: ['2'],
  },
  {
    name: '配列の要素への代入',
    source: `intdim a 3\nif 1 a[1]=7\nint2str s a[1]\nsendln s\n`,
    sends: ['7'],
  },
  {
    name: '変数に値を入れるコマンド',
    source: `if 1 int2str t 5\nsendln t\n`,
    sends: ['5'],
  },
  {
    name: 'then の後ろのコマンド',
    source: `if 1 then int2str t 6\nsendln t\n`,
    sends: ['6'],
  },
  {
    name: 'サブルーチンの中の return',
    source: `call sub\nsendln 'after'\nend\n:sub\nx = 1\nif x return\nsendln 'never'\nreturn\n`,
    sends: ['after'],
  },
]

for (const testCase of CASES) {
  const evaluated = evaluateTTL(testCase.source).sendEntries.map((entry) => entry.payload)
  assert.deepEqual(evaluated, testCase.sends, `送信データ: ${testCase.name}`)

  const state = await runDryRun({ source: testCase.source, dialogAdapter: createMockDialogAdapter([]) })
  const dryRunSends = state.events.filter((event) => event.kind === 'send').map((event) => event.payload)
  assert.deepEqual(dryRunSends, testCase.sends, `ドライラン: ${testCase.name}`)

  const warnings = analyzeTTL(testCase.source).diagnostics.filter((d) => d.severity !== 'info')
  assert.deepEqual(warnings.map((d) => `L${d.line} ${d.message}`), [], `診断: ${testCase.name}`)
}

// 代入の始まりは、条件の式が終わったところで探す（条件の中の = は比較）
function tailOf(line: string): string | null {
  const tokens = tokenizeLine(line, 1)
  const start = findSingleLineIfTailStart(tokens, 0)
  return start === null ? null : tokens[start]!.text
}
assert.equal(tailOf('if result A=0'), 'A')
assert.equal(tailOf('if a = 1 b = 2'), 'b')
assert.equal(tailOf('if (a + 1) > 2 c := 3'), 'c')
assert.equal(tailOf('if not a b = 1'), 'b')
assert.equal(tailOf('if a = 1'), null)
assert.equal(tailOf('if a = -1 and b = 2'), null)
assert.equal(tailOf('if a b'), null)
assert.equal(tailOf('if a > 1 goto x'), 'goto')

// Format 2 の if と elseif は then で終わる。then の無い if のブロックは 4.90 以降は構文エラー（公式マニュアルの NOTICE）
function thenErrors(source: string): number[] {
  return analyzeTTL(source).diagnostics.filter((d) => d.severity === 'error').map((d) => d.line)
}
assert.deepEqual(thenErrors(`code = 100\nif code != 100\n  sendln 'a'\nelse\n  sendln 'b'\nendif\n`), [2])
assert.deepEqual(thenErrors(`if 1 then\nelseif 0\nendif\n`), [2])
assert.deepEqual(thenErrors(`if 1 then\nelseif 0 then\nelse\nendif\nif result A=0\nif 1 goto x\n:x\n`), [])

console.log('single-line-if-tail: ok')
