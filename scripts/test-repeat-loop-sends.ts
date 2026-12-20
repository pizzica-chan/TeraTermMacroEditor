/**
 * 回数を解析で決められないループ（while / until / do と、回数の決まらない for）の送信データ
 * 評価の上限の回数ぶん同じ行を並べず、1 回目の分だけに「繰り返し」の印を付ける
 */
import assert from 'node:assert/strict'
import { findSampleMacro } from '../src/app/sampleMacros.ts'
import { evaluateTTL, type SendEntry } from '../src/ttl/evaluator.ts'
import { createMockDialogAdapter, runDryRun } from '../src/ttl/dryRun.ts'

function sends(source: string, branchAssumptions?: Map<number, boolean>): SendEntry[] {
  return evaluateTTL(source, branchAssumptions ? { branchAssumptions } : undefined).sendEntries
}

function summary(entries: SendEntry[]): string[] {
  return entries.map((entry) => {
    const mark = entry.repeatInfo ? ` [${entry.repeatInfo.loopCommand} L${entry.repeatInfo.loopLine}]` : ''
    return `L${entry.line} ${entry.payload}${mark}`
  })
}

// ファイルの終わりまで読むループ（マニュアルの filereadln の例と同じ形）
assert.deepEqual(
  summary(sends(`sendln 'before'
fileopen fh 'hosts.txt' 0 1
while 1
  filereadln fh host
  if result = 1 then
    break
  endif
  sendln 'ping'
endwhile
sendln 'after'
`)),
  ['L1 before', 'L8 ping [while L3]', 'L10 after'],
)

// 条件の無い do ～ loop と、条件が真にならない until
assert.deepEqual(summary(sends(`do\n  sendln 'x'\n  wait '$'\nloop\n`)), ['L2 x [do L1]'])
assert.deepEqual(summary(sends(`until 0\n  sendln 'x'\n  wait '$'\nenduntil\n`)), ['L2 x [until L1]'])

// 回数が決まるループは、これまでどおり回数ぶん並べ、印を付けない
assert.deepEqual(
  summary(sends(`i = 0\nwhile i < 3\n  sendln 'x'\n  wait '$'\n  i = i + 1\nendwhile\n`)),
  ['L3 x', 'L3 x', 'L3 x'],
)
assert.deepEqual(
  summary(sends(`i = 0\nwhile 1\n  i = i + 1\n  sendln 'x'\n  wait '$'\n  if i = 2 then\n    break\n  endif\nendwhile\n`)),
  ['L4 x', 'L4 x'],
)

// for で展開したループの中では、for の回ごとに 1 回分を出す
const inFor = sends(`for i 1 2\n  while 1\n    sendln 'x'\n    wait '$'\n  endwhile\nnext\n`)
assert.deepEqual(summary(inFor), ['L3 x [while L2]', 'L3 x [while L2]'])
assert.deepEqual(inFor.map((entry) => entry.loopInfo?.value), [1, 2])

// 入れ子では、内側のループの行には内側のループの印を付ける
assert.deepEqual(
  summary(sends(`while 1
  sendln 'a'
  wait '$'
  while 1
    sendln 'b'
    wait '$'
  endwhile
endwhile
`)),
  ['L2 a [while L1]', 'L5 b [while L4]'],
)

// サンプルの「ファイルのホスト名を順に処理する」で、空でない行の分岐を真と仮定したとき
const hostList = findSampleMacro('host-list')!.text
const pingLine = hostList.split('\n').findIndex((line) => line.includes('sendln command')) + 1
const ifLine = hostList.split('\n').findIndex((line) => line.includes('if result > 0 then')) + 1
assert.deepEqual(
  summary(sends(hostList, new Map([[ifLine, true]]))).map((text) => text.replace(/^L\d+ .*? \[/, '[')),
  [`[while L${hostList.split('\n').findIndex((line) => line.startsWith('while 1')) + 1}]`],
)
assert.equal(sends(hostList, new Map([[ifLine, true]]))[0]!.line, pingLine)

function summaryWithZero(entries: SendEntry[]): string[] {
  return entries.map((entry) => {
    const info = entry.repeatInfo
    const mark = info ? ` [${info.loopCommand} L${info.loopLine}${info.mayBeZero ? ' 0' : ''}]` : ''
    return `L${entry.line} ${entry.payload}${mark}`
  })
}

// while の条件を決められないときは、1 回分を「0 回のこともある」印で出す（以前は 1 行も出なかった）
assert.deepEqual(
  summaryWithZero(sends(`yesnobox 'a' 'b'\nwhile result\n  sendln 'x'\n  yesnobox 'a' 'b'\nendwhile\nsendln 'after'\n`)),
  ['L3 x [while L2 0]', 'L6 after'],
)
// 本体の中の end は、ループの後ろの送信を消さない（本体は 1 回も実行しないことがある）
assert.deepEqual(
  summaryWithZero(sends(`yesnobox 'a' 'b'\nwhile result\n  sendln 'x'\n  end\nendwhile\nsendln 'after'\n`)),
  ['L3 x [while L2 0]', 'L6 after'],
)
// 本体の代入は、未確定の if と同じく後ろの行へ伝えない
{
  const result = evaluateTTL(`n = 5\nyesnobox 'a' 'b'\nwhile result\n  n = 7\nendwhile\nsendln 'after'\n`)
  assert.deepEqual(result.beforeLine.get(6)?.get('n'), { kind: 'int', value: 5 })
}
// 2 回目から条件を決められなくなったときは、決まった回の後ろに 1 回分を印付きで出す
assert.deepEqual(
  summaryWithZero(sends(`result = 1\nwhile result\n  sendln 'x'\n  yesnobox 'a' 'b'\nendwhile\n`)),
  ['L3 x', 'L3 x [while L2 0]'],
)
// 外側のループが 0 回のことがあるなら、内側のループの行にもそう出す
assert.deepEqual(
  summaryWithZero(sends(`yesnobox 'a' 'b'\nwhile result\n  while 1\n    sendln 'x'\n    wait '$'\n  endwhile\nendwhile\n`)),
  ['L4 x [while L3 0]'],
)

// do ～ loop while の条件を決められないときは、1 回分に印を付ける（do は少なくとも 1 回実行する）
assert.deepEqual(
  summaryWithZero(sends(`do\n  sendln 'x'\n  yesnobox 'a' 'b'\nloop while result\nsendln 'after'\n`)),
  ['L2 x [do L1]', 'L5 after'],
)

// do と loop には while ／ until の条件を書ける（公式マニュアルの do, loop）
assert.deepEqual(summary(sends(`i = 0\ndo while i < 2\n  sendln 'x'\n  i = i + 1\nloop\nsendln 'after'\n`)), ['L3 x', 'L3 x', 'L6 after'])
assert.deepEqual(summary(sends(`i = 0\ndo until i = 2\n  sendln 'x'\n  i = i + 1\nloop\n`)), ['L3 x', 'L3 x'])
assert.deepEqual(summary(sends(`i = 0\ndo\n  sendln 'x'\n  i = i + 1\nloop until i = 3\n`)), ['L3 x', 'L3 x', 'L3 x'])
// do に書いた条件が偽なら 1 回も実行しない。loop に書いた条件なら 1 回は実行する
assert.deepEqual(summary(sends(`do while 0\n  sendln 'x'\nloop\nsendln 'after'\n`)), ['L4 after'])
assert.deepEqual(summary(sends(`do\n  sendln 'x'\nloop while 0\n`)), ['L2 x'])
assert.deepEqual(
  summaryWithZero(sends(`yesnobox 'a' 'b'\ndo while result\n  sendln 'x'\nloop\n`)),
  ['L3 x [do L2 0]'],
)

// continue は次の回へ進む（以前はループ全体を終えていた）
assert.deepEqual(
  summary(sends(`for i 1 3\n  if i = 2 then\n    continue\n  endif\n  int2str s i\n  sendln 'x' s\nnext\nsendln 'after'\n`)),
  ['L6 x1', 'L6 x3', 'L8 after'],
)
assert.deepEqual(
  summary(sends(`i = 0\nwhile i < 3\n  i = i + 1\n  if i = 2 continue\n  int2str s i\n  sendln s\nendwhile\n`)),
  ['L6 1', 'L6 3'],
)
assert.deepEqual(
  summary(sends(`i = 0\nuntil i >= 3\n  i = i + 1\n  if i = 2 continue\n  int2str s i\n  sendln s\nenduntil\n`)),
  ['L6 1', 'L6 3'],
)

// 回数の決まらない for と、回数が多すぎて展開しない for も 1 回分だけ評価する。
// 以前は印を付けず、1 回だけ送るように見えていた
{
  const unknown = sends(`getenv 'N' s\nstr2int n s\nfor i 1 n\n  sendln 'x'\nnext\nsendln 'end'\n`)
  assert.deepEqual(summary(unknown), ['L4 x [for L3]', 'L6 end'])
  assert.equal(unknown[0]!.repeatInfo?.count, undefined)
  assert.equal(unknown[0]!.repeatInfo?.mayBeZero, undefined, 'for は 1 回は回る')
  const many = sends(`for i 1 1000\n  sendln 'x'\nnext\n`)
  assert.deepEqual(summary(many), ['L2 x [for L1]'])
  assert.equal(many[0]!.repeatInfo?.count, 1000)
  // 展開する for には付けない
  assert.ok(sends(`for i 1 3\n  sendln 'x'\nnext\n`).every((entry) => !entry.repeatInfo))
}

// ドライランも、展開しない for を 1 回分だけ実行したことを警告で知らせる（以前は何も出さなかった）
for (const source of [`for i 1 1000\n  sendln 'x'\nnext\n`, `getenv 'N' s\nstr2int n s\nfor i 1 n\n  sendln 'x'\nnext\n`]) {
  const state = await runDryRun({ source, dialogAdapter: createMockDialogAdapter([]) })
  assert.equal(state.events.filter((e) => e.kind === 'warning' && e.message.includes('1 回分だけ実行')).length, 1, source)
}

console.log('repeat-loop-sends: ok')
