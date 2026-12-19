/**
 * ツールバーの「サンプル」から開くマクロ
 * 参考に開くものなので、エディタがエラーも警告も出さないことを確かめる
 */
import assert from 'node:assert/strict'
import { findSampleMacro, SAMPLE_MACROS } from '../src/app/sampleMacros.ts'
import { analyzeTTL } from '../src/ttl/analyzer.ts'
import { evaluateTTL } from '../src/ttl/evaluator.ts'

assert.ok(SAMPLE_MACROS.length > 0)

const ids = new Set<string>()
const fileNames = new Set<string>()
for (const sample of SAMPLE_MACROS) {
  assert.ok(!ids.has(sample.id), `id が重複しています: ${sample.id}`)
  ids.add(sample.id)
  assert.ok(!fileNames.has(sample.fileName), `ファイル名が重複しています: ${sample.fileName}`)
  fileNames.add(sample.fileName)
  assert.ok(sample.fileName.endsWith('.ttl'), sample.fileName)

  // ツールバーの HTML にそのまま埋め込むので、HTML で特別な意味を持つ文字を使わない
  for (const text of [sample.id, sample.title]) {
    assert.ok(!/[<>&"']/.test(text), `HTML に埋め込めない文字があります: ${text}`)
  }

  assert.equal(findSampleMacro(sample.id), sample)

  const analysis = analyzeTTL(sample.text, { checkFlushrecvBeforeSend: true, checkConsecutiveSend: true })
  assert.deepEqual(
    analysis.diagnostics.map((d) => `L${d.line} ${d.severity}: ${d.message}`),
    [],
    `${sample.id} に診断が出ています`,
  )
}

assert.equal(findSampleMacro('no-such-sample'), undefined)

// 接続できたあとに送るコマンドが、送信データに載る
const sshLogin = evaluateTTL(findSampleMacro('ssh-login')!.text)
assert.deepEqual(
  sshLogin.sendEntries.map((entry) => entry.payload),
  ['hostname'],
)

// for の終わりの値を含めて、配列の 3 つのコマンドをすべて送る
const commandList = evaluateTTL(findSampleMacro('command-list')!.text)
assert.deepEqual(
  commandList.sendEntries.map((entry) => entry.payload),
  ['hostname', 'uptime', 'df -h'],
)

console.log('sample-macros: ok')
