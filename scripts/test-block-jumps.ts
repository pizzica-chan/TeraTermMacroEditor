/**
 * ブロック（if / for / while など）の中の goto ／ call ／ return
 * - ブロックの中から call したサブルーチンの送信を、送信データとドライランに出す
 * - ブロックの外への goto と、サブルーチンの中のブロックからの return で、後ろの行へ落ちない
 * 以前は、ブロックの外へのジャンプを捨てて、ブロックの次の行から続けていた
 */
import assert from 'node:assert/strict'
import { evaluateTTL } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'
import { analyzeTTL } from '../src/ttl/analyzer.ts'
import { GOTO_OUT_OF_LOOP_DIAG_CODE } from '../src/ttl/gotoOutOfLoop.ts'

const CASES: Array<{ name: string; source: string; sends: string[] }> = [
  {
    name: 'if の中の call',
    source: `if 1 then\n  call sub\nendif\nsendln 'main'\nend\n:sub\nsendln 'sub'\nreturn\n`,
    sends: ['sub', 'main'],
  },
  {
    name: 'for の中の call',
    source: `for i 1 2\n  call sub\nnext\nsendln 'main'\nend\n:sub\nint2str s i\nsendln 'sub' s\nreturn\n`,
    sends: ['sub1', 'sub2', 'main'],
  },
  {
    name: '単行 if の call（for の中）',
    source: `for i 1 2\n  if i = 2 call sub\nnext\nend\n:sub\nint2str s i\nsendln 'sub' s\nreturn\n`,
    sends: ['sub2'],
  },
  {
    name: 'if の中から外への goto',
    source: `sendln 'a'\nif 1 then\n  goto out\nendif\nsendln 'never'\n:out\nsendln 'after'\n`,
    sends: ['a', 'after'],
  },
  {
    name: 'サブルーチンの中の if からの return',
    source: `call sub\nsendln 'main'\nend\n:sub\nif 1 then\n  sendln 'in'\n  return\nendif\nsendln 'never'\nreturn\n`,
    sends: ['in', 'main'],
  },
  {
    name: '入れ子の call',
    source: `for i 1 2\n  call a\nnext\nend\n:a\nsendln 'a'\ncall b\nreturn\n:b\nif 1 then\n  sendln 'b'\n  return\nendif\nreturn\n`,
    sends: ['a', 'b', 'a', 'b'],
  },
  {
    name: 'ループの中の goto（公式マニュアルは break を使うよう書いている）',
    source: `while 1\n  sendln 'x'\n  goto out\nendwhile\nsendln 'never'\n:out\nsendln 'after'\n`,
    sends: ['x', 'after'],
  },
]

for (const testCase of CASES) {
  const evaluated = evaluateTTL(testCase.source).sendEntries
  assert.deepEqual(evaluated.map((entry) => entry.payload), testCase.sends, `送信データ: ${testCase.name}`)
  assert.ok(evaluated.every((entry) => !entry.repeatInfo), `送信データに繰り返しの印が無い: ${testCase.name}`)

  const state = await runDryRun({ source: testCase.source, dialogAdapter: createMockDialogAdapter([]) })
  const dryRunSends = state.events.filter((event) => event.kind === 'send').map((event) => event.payload)
  assert.deepEqual(dryRunSends, testCase.sends, `ドライラン: ${testCase.name}`)
}

// for の中から call したサブルーチンの行にも、for の回が付く
const inFor = evaluateTTL(CASES[1]!.source).sendEntries
assert.deepEqual(inFor.slice(0, 2).map((entry) => entry.loopInfo?.value), [1, 2])

// ループの外への goto には警告を出す（公式マニュアルの goto は、ループを抜けるには break を使うよう書いている）
function gotoWarnings(source: string): number[] {
  return analyzeTTL(source).diagnostics.filter((d) => d.code === GOTO_OUT_OF_LOOP_DIAG_CODE).map((d) => d.line)
}
assert.deepEqual(gotoWarnings(CASES[6]!.source), [3])
assert.deepEqual(gotoWarnings(`for i 1 3\n  if i = 2 goto out\nnext\n:out\n`), [2])
assert.deepEqual(gotoWarnings(`for i 1 3\n  if i = 2 then goto out\nnext\n:out\n`), [2])
// ループの中のラベルへの goto と、if だけを抜ける goto には出さない
assert.deepEqual(gotoWarnings(`while 1\n  :top\n  if result goto top\n  break\nendwhile\n`), [])
assert.deepEqual(gotoWarnings(CASES[3]!.source), [])

// end の後ろのサブルーチンは、call で実行するので「到達しません」と出さない（以前は出していた）
function unreachableLines(source: string): number[] {
  return analyzeTTL(source).diagnostics.filter((d) => d.message.includes('到達しません')).map((d) => d.line)
}
assert.deepEqual(unreachableLines(`call sub\nend\n:sub\nsendln 'x'\nreturn\n`), [])
assert.deepEqual(unreachableLines(CASES[1]!.source), [])
assert.deepEqual(unreachableLines(`call sub\nend\nsendln 'dead'\n:sub\nsendln 'x'\nreturn\nsendln 'dead2'\n`), [3, 7])
// どこからも呼ばないラベルは、end の後ろなら到達しない
assert.deepEqual(unreachableLines(`end\n:orphan\nsendln 'x'\n`), [2, 3])
// 単行 if の call も call として数える（return の警告を出さない）
assert.ok(
  !analyzeTTL(CASES[2]!.source).diagnostics.some((d) => d.message.includes('call がありません')),
  'single-line if call counts as call',
)

// ループの外の break ／ continue には警告を出す（ドライランはエラーにする。以前の診断は何も出さなかった）
function loopControlWarnings(source: string): number[] {
  return analyzeTTL(source).diagnostics.filter((d) => d.message.includes('ループ内でのみ')).map((d) => d.line)
}
assert.deepEqual(loopControlWarnings(`break\n`), [1])
assert.deepEqual(loopControlWarnings(`x = 1\nif x continue\n`), [2])
assert.deepEqual(loopControlWarnings(`if 1 then\n  break\nendif\n`), [2])
assert.deepEqual(loopControlWarnings(`for i 1 2\n  if i = 1 continue\nnext\nwhile 1\n  if 1 then\n    break\n  endif\nendwhile\n`), [])

// else は if のブロックの最後の枝。else の後ろの elseif ／ else と、if の無い else は誤り（以前は何も出さなかった）
function elseErrors(source: string): string[] {
  return analyzeTTL(source).diagnostics.filter((d) => d.message.includes("に対応する 'if'") || d.message.includes("'else' の後ろに")).map((d) => `L${d.line} ${d.message}`)
}
assert.deepEqual(elseErrors(`if 1 then\nelse\nelseif 1 then\nendif\n`), ["L3 'else' の後ろに 'elseif' は書けません"])
assert.deepEqual(elseErrors(`if 1 then\nelse\nelse\nendif\n`), ["L3 'else' の後ろに 'else' は書けません"])
assert.deepEqual(elseErrors(`for i 1 2\nelse\nnext\n`), ["L2 'else' に対応する 'if' がありません"])
assert.deepEqual(elseErrors(`if 1 then\nelseif 0 then\nelse\nendif\nif 1 then\n  if 0 then\n  else\n  endif\nelse\nendif\n`), [])

console.log('block-jumps: ok')
