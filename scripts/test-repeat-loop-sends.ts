/**
 * 回数を解析で決められないループ（while / until / do）の送信データ
 * 評価の上限の回数ぶん同じ行を並べず、1 回目の分だけに「繰り返し」の印を付ける
 */
import assert from 'node:assert/strict'
import { findSampleMacro } from '../src/app/sampleMacros.ts'
import { evaluateTTL, type SendEntry } from '../src/ttl/evaluator.ts'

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

console.log('repeat-loop-sends: ok')
