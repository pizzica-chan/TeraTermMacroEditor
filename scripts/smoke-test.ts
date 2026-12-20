/** 主要モジュールのスモークテスト（実行時エラー検出用） */
import { analyzeTTL } from '../src/ttl/analyzer'
import { checkCommandArgs } from '../src/ttl/argChecker'
import { evaluateTTL } from '../src/ttl/evaluator'
import { formatSendPayloadForDisplay } from '../src/ttl/sendText'
import { findIncludeRefs, computeLoopValues } from '../src/ttl/includeRefs'
import { computeStrcopySubstring, computeStrcompare, computeStrlen, computeStrscan, computeStrsplit, computeStrjoin, computeStrspecial, computeRotateLeft, computeRotateRight, computeChecksum16, computeChecksum32, computeCrc16, computeCrc32, parseStr2int } from '../src/ttl/staticCommandEval'
import { collectDropFileEntries } from '../src/app/workspaceFileService'
import { tokenizeLine, stripComments } from '../src/ttl/tokenize'
import { TTL_COMMANDS } from '../src/ttl/commands'
import { COMMAND_ARG_SPECS } from '../src/ttl/commandArgs'

let passed = 0
let failed = 0

function assert(cond: boolean, label: string, detail?: unknown) {
  if (cond) {
    passed++
    console.log(`  OK  ${label}`)
  } else {
    failed++
    console.error(`  NG  ${label}`, detail ?? '')
  }
}

console.log('=== 1. tokenize ===')
const tokens = tokenizeLine("server[0] = 'hello'", 1)
assert(tokens.some((t) => t.kind === 'string'), 'string literal tokenized')
assert(stripComments('; comment\nx = 1').length === 2, 'stripComments keeps lines')

console.log('\n=== 2. staticCommandEval ===')
assert(computeStrcopySubstring('tera term', 6, 4) === 'term', 'strcopy')
assert(parseStr2int('0x7b') === 123, 'str2int hex')
assert(computeStrcompare('abc', 'def') === -1, 'strcompare less')
assert(computeStrcompare('abc', 'abc') === 0, 'strcompare equal')
assert(computeStrcompare('def', 'abc') === 1, 'strcompare greater')

console.log('\n=== 2b. static result commands ===')
assert(computeStrlen('abc') === 3, 'strlen ascii bytes')
assert(computeStrlen('マクロ') === 9, 'strlen utf8 multibyte')
assert(computeStrscan('tera term', 'term') === 6, 'strscan position')
assert(computeStrscan('tera term', 'xyz') === 0, 'strscan not found')

const split1 = computeStrsplit(',,Sun,Mon,Tue,,Thu,Fri,Sat', ',', 7)
assert(split1.groups[6] === 'Thu,Fri,Sat' && split1.result === 7, 'strsplit overflow merge')
const split2 = computeStrsplit('1,2,3,4,5,6,7,8,9,0', ',')
assert(split2.groups[8] === '9' && split2.result === 10, 'strsplit default cap')
assert(computeStrjoin(['Jan', 'Feb', 'Mar'], ',') === 'Jan,Feb,Mar', 'strjoin')
const cs = 'this is a test string to be checksum16ed'
assert(computeChecksum16(cs) === 3673, 'checksum16')
assert(computeChecksum32(cs) === 3673, 'checksum32')
assert(computeCrc16(cs) === 55192, 'crc16')
assert(computeCrc32(cs) === 3864722525, 'crc32')
assert(computeStrspecial('AB\\tCD\\nEF\\nGH') === 'AB\tCD\nEF\nGH', 'strspecial escapes')
assert(computeRotateLeft(0x80000000, 4) === 0x00000008, 'rotateleft official example')
assert(computeRotateRight(0x00000008, 4) === 0x80000000, 'rotateright official example')

const strspecialEval = evaluateTTL(`str = 'AB\\tCD\\nEF\\nGH'\nstrspecial str\nend`)
const strVar = strspecialEval.afterLine.get(2)?.get('str')
assert(
  strVar?.kind === 'str' && strVar.value === 'AB\tCD\nEF\nGH',
  'evaluator strspecial',
  strVar,
)

const rotateEval = evaluateTTL(`rotateleft b $80000000 4\nend`)
const bVar = rotateEval.afterLine.get(1)?.get('b')
assert(bVar?.kind === 'int' && bVar.value === 8, 'evaluator rotateleft', bVar)

const rotateAnalyzer = analyzeTTL(`rotateleft x $80000000 4`)
const xVar = rotateAnalyzer.variables.find((v) => v.name === 'x')
assert(xVar?.constantValue === 8, 'analyzer rotateleft', xVar?.constantValue)

const sendVariants = evaluateTTL(
  `sendtext 'ABC'\nsendlnbroadcast 'x'\nsetmulticastname 'mc'\nsendmulticast mc 'p'`,
)
assert(
  sendVariants.sendEntries.map((e) => `${e.command}:${e.payload}`).join('|') ===
    'sendtext:ABC|sendlnbroadcast:x|sendmulticast:p',
  'send variant recording',
  sendVariants.sendEntries,
)
assert(sendVariants.sendEntries[1]?.addsNewline === true, 'sendlnbroadcast adds newline')

const splitJoinAnalyzer = analyzeTTL(`strsplit 'a,b,c' ',' 3\nstrjoin out ',' 3`)
const outVar = splitJoinAnalyzer.variables.find((v) => v.name === 'out')
assert(outVar?.constantString === 'a,b,c', 'analyzer strsplit feeds strjoin', outVar?.constantString)
const gms1 = splitJoinAnalyzer.variables.find((v) => v.name === 'groupmatchstr1')
assert(gms1?.constantString === 'a', 'analyzer strsplit sets groupmatchstr1', gms1?.constantString)

console.log('\n=== 3. includeRefs ===')
const includeSrc = `bbb = ''
include bbb
kaisuu = 10
for i 0 kaisuu
  include host[i]
next`
const refs = findIncludeRefs(includeSrc)
assert(refs.length === 2, 'findIncludeRefs count', refs.length)
assert(refs[1]?.loopContext?.values.length === 11, 'loop values 0-10', refs[1]?.loopContext?.values.length)
assert(computeLoopValues(0, 10).length === 11, 'computeLoopValues')

console.log('\n=== 4. analyzer ===')
const arraySrc = `CountCommand = 3
strdim pass CountCommand
pass[5] = "root,パスワード"`
const arrayAnalysis = analyzeTTL(arraySrc)
assert(
  arrayAnalysis.diagnostics.some((d) => d.message.includes('範囲外')),
  'array index out of range warning',
  arrayAnalysis.diagnostics,
)
const forSrc = `for i 0 2
  sendln server[i]
next
strdim server 3`
const forAnalysis = analyzeTTL(forSrc)
assert(!forAnalysis.diagnostics.some((d) => d.message.includes('i') && d.message.includes('未定義')), 'for loop var not undefined')

console.log('\n=== 5. evaluator ===')
const gettimeSrc = `
gettime time_now_str "%Y/%m/%d %H:%M:%S"
strconcat time_now_str 'aaaa'
CMD = "echo "
strconcat CMD time_now_str
sendln CMD`
const evalResult = evaluateTTL(gettimeSrc)
const sendPayload = evalResult.sendEntries[0]?.payload ?? ''
assert(sendPayload.includes('の出力'), 'gettime command-output placeholder preserved after strconcat', sendPayload)

const strcopySrc = `strcopy 'tera term' 6 4 substr\nsend substr`
const strcopyEval = evaluateTTL(strcopySrc)
assert(strcopyEval.sendEntries[0]?.payload === 'term', 'strcopy send', strcopyEval.sendEntries[0]?.payload)

const waitHexEval = evaluateTTL(`wait 'OK'#10'>'\nend`)
const waitMatchstr = waitHexEval.afterLine.get(1)?.get('matchstr')
assert(
  waitMatchstr?.kind === 'str' && waitMatchstr.value === 'OK' + String.fromCharCode(10) + '>',
  'wait hex pattern in evaluator matchstr',
  waitMatchstr,
)

const sendCtrlEval = evaluateTTL(`send #3\nsend 'A'#13'B'\nend`)
assert(sendCtrlEval.sendEntries[0]?.payload === String.fromCharCode(3), 'send #3 payload', sendCtrlEval.sendEntries[0]?.payload)
assert(
  sendCtrlEval.sendEntries[1]?.payload === 'A' + String.fromCharCode(13) + 'B',
  'send literal with #13 payload',
  sendCtrlEval.sendEntries[1]?.payload,
)
assert(formatSendPayloadForDisplay(String.fromCharCode(3)) === '#3', 'display control #3')
assert(
  formatSendPayloadForDisplay('A' + String.fromCharCode(13) + 'B') === 'A#13B',
  'display mixed literal and control',
)

const assignCtrlEval = evaluateTTL(`dddd = 'aaaaa'#13#10'bbbbb'\nend`)
const dddd = assignCtrlEval.afterLine.get(1)?.get('dddd')
assert(
  dddd?.kind === 'str' &&
    dddd.value === 'aaaaa' + String.fromCharCode(13, 10) + 'bbbbb',
  'assignment joins #13#10 literals',
  dddd,
)

const strconcatCtrlEval = evaluateTTL(`msg = 'a'\nstrconcat msg 'b'#13'c'\nend`)
const msg = strconcatCtrlEval.afterLine.get(2)?.get('msg')
assert(
  msg?.kind === 'str' && msg.value === 'ab' + String.fromCharCode(13) + 'c',
  'strconcat joins #13 literals',
  msg,
)

const intAssignEval = evaluateTTL(`n = 1\nx = n+1\ny = n'0'\nend`)
const xVal = intAssignEval.afterLine.get(2)?.get('x')
assert(xVal?.kind === 'int' && xVal.value === 2, 'x = n+1 stays integer', xVal)
const yVal = intAssignEval.afterLine.get(3)?.get('y')
assert(yVal?.kind === 'str' && yVal.value === '10', 'y = n adjacent string literal', yVal)

const waitResultEval = evaluateTTL(`wait 'x'\nif result=1\nsend 'ok'\nendif\nend`)
assert(
  waitResultEval.sendEntries[0]?.payload === 'ok',
  'wait sets result=1 for static if chain',
  waitResultEval.sendEntries,
)

const bareWaitEval = evaluateTTL(`wait\nif result=1\nsend 'ok'\nendif\nend`)
assert(
  bareWaitEval.sendEntries[0]?.payload === 'ok',
  'bare wait sets result=1',
  bareWaitEval.sendEntries,
)

const recvlnResultEval = evaluateTTL(`recvln\nif result=1\nsend 'ok'\nelse\nsend 'no'\nendif\nend`)
assert(
  recvlnResultEval.sendEntries[0]?.payload === 'ok',
  'recvln sets result=1 and inputstr origin',
  recvlnResultEval.sendEntries,
)

const waitrecvEval = evaluateTTL(`waitrecv 'ab' 2 1\nend`)
const waitrecvInput = waitrecvEval.afterLine.get(1)?.get('inputstr')
assert(
  waitrecvInput?.kind === 'str' && waitrecvInput.value === 'ab' && waitrecvInput.origin === 'match-received',
  'waitrecv sets inputstr substring',
  waitrecvInput,
)

const strcompareEval = evaluateTTL(
  `strcompare 'abc' 'def'\nif result = -1 then\nsend 'less'\nendif\nstrcompare 'same' 'same'\nif result = 0 then\nsend 'eq'\nendif\nend`,
)
assert(strcompareEval.sendEntries[0]?.payload === 'less', 'strcompare sets result=-1 for if')
assert(strcompareEval.sendEntries[1]?.payload === 'eq', 'strcompare sets result=0 for if')

const strscanEval = evaluateTTL(`strscan 'tera term' 'term'\nif result = 6 then\nsend 'hit'\nendif\nend`)
assert(strscanEval.sendEntries[0]?.payload === 'hit', 'strscan sets result position for if')

const strlenEval = evaluateTTL(`strlen 'abc'\nif result = 3 then\nsend 'len'\nendif\nend`)
assert(strlenEval.sendEntries[0]?.payload === 'len', 'strlen sets byte length in result')

const str2intOk = evaluateTTL(`str2int val '123'\nif result = 1 then\nint2str s val\nsend s\nendif\nend`)
assert(str2intOk.sendEntries[0]?.payload === '123', 'str2int success sets result=1')

const str2intNg = evaluateTTL(`str2int val 'abc'\nif result = 0 then\nsend 'fail'\nendif\nend`)
assert(str2intNg.sendEntries[0]?.payload === 'fail', 'str2int failure sets result=0')

const ifdefinedEval = evaluateTTL(`x = 1\nifdefined x\nif result = 1 then\nsend 'int'\nendif\nendif\nend`)
assert(ifdefinedEval.sendEntries[0]?.payload === 'int', 'ifdefined integer type')

const singleLineIfWait = evaluateTTL(`if 1 then wait 'pat'\nend`)
const slWaitMatch = singleLineIfWait.afterLine.get(1)?.get('matchstr')
assert(
  slWaitMatch?.kind === 'str' && slWaitMatch.value === 'pat',
  'single-line if then wait',
  slWaitMatch,
)

const undefinedWaitVar = evaluateTTL(`wait missing\nend`)
const undefinedWaitMatch = undefinedWaitVar.afterLine.get(1)?.get('matchstr')
assert(
  undefinedWaitMatch?.kind === 'str' && undefinedWaitMatch.value === '〈受信データ〉',
  'wait with undefined variable does not use variable name as pattern',
  undefinedWaitMatch,
)

console.log('\n=== 6. command registry ===')
const missingSpecs = [...TTL_COMMANDS].filter((c) => !(c in COMMAND_ARG_SPECS))
assert(missingSpecs.length === 0, 'all TTL_COMMANDS have arg specs', missingSpecs)

console.log('\n=== 6b. inputbox #NN 連結引数 ===')
const inputboxCtrl = analyzeTTL(`inputbox 'aaaaa'#13#10'bbbbb' ''\nend`)
assert(
  !inputboxCtrl.diagnostics.some((d) => d.message.includes('引数が多すぎます')),
  'inputbox with #13#10 in message is not too many args',
  inputboxCtrl.diagnostics,
)
const inputboxLine = stripComments(`inputbox 'aaaaa'#13#10'bbbbb' ''`)[0]!
const inputboxTokens = tokenizeLine(inputboxLine, 1)
assert(
  checkCommandArgs('inputbox', inputboxTokens, 1, 1).length === 0,
  'inputbox arg count accepts grouped string',
)

console.log('\n=== 7. SAMPLE_MACRO (editor default) ===')
const sample = `; Tera Term マクロ サンプル
timeout = 30
hostname = '192.168.1.1'
username = 'admin'
password = 'secret'
connect hostname
UsernamePrompt = 'login:'
PasswordPrompt = 'Password:'
while 1
  wait UsernamePrompt
  sendln username
  wait PasswordPrompt
  sendln password
  wait '$'
  break
endwhile
messagebox 'ログイン完了' 'info'
end`
const sampleAnalysis = analyzeTTL(sample)
const sampleEval = evaluateTTL(sample)
assert(sampleAnalysis.diagnostics.filter((d) => d.severity === 'error').length === 0, 'sample no errors', sampleAnalysis.diagnostics)
assert(sampleEval.sendEntries.length >= 2, 'sample send entries', sampleEval.sendEntries.length)

console.log('\n=== 8. subroutine (call/goto/return) ===')
const callExtraArgs = analyzeTTL(`call mysub 'a' 'b'\n:mysub\nreturn`)
assert(
  callExtraArgs.diagnostics.some((d) => d.message.includes('引数が多すぎます')),
  'call extra args rejected (official spec)',
  callExtraArgs.diagnostics,
)

const undefinedLabel = analyzeTTL(`goto missing\n:defined`)
assert(
  undefinedLabel.diagnostics.some((d) => d.message.includes("':missing'") && d.message.includes('定義されていません')),
  'undefined goto label warning',
  undefinedLabel.diagnostics,
)

const colonLabelCall = analyzeTTL(`call :mysub\n:mysub\nreturn`)
assert(
  !colonLabelCall.diagnostics.some((d) => d.message.includes('定義されていません')),
  'call :label resolves label token',
  colonLabelCall.diagnostics,
)

const gotoDead = analyzeTTL(`goto sub\nunreachable\n:sub\nreturn`)
assert(
  gotoDead.diagnostics.some((d) => d.line === 2 && d.message.includes('フォールスルー')),
  'goto marks fallthrough dead code',
  gotoDead.diagnostics,
)

const labelEntry = analyzeTTL(`goto sub\n:sub\nreachable\nreturn`)
assert(
  !labelEntry.diagnostics.some((d) => d.line === 3 && d.message.includes('到達しません')),
  'label entry resets fallthrough dead',
  labelEntry.diagnostics,
)

const callFallthrough = analyzeTTL(`call sub\nstill_reachable\n:sub\nreturn`)
assert(
  !callFallthrough.diagnostics.some((d) => d.line === 2 && d.message.includes('到達しません')),
  'call does not mark fallthrough dead',
  callFallthrough.diagnostics,
)

const returnDead = analyzeTTL(`:sub\nreturn\ndead\nend`)
assert(
  returnDead.diagnostics.some((d) => d.line === 3 && d.message.includes('フォールスルー')),
  'return marks fallthrough dead code',
  returnDead.diagnostics,
)

const returnNoCall = analyzeTTL(`return\nend`)
assert(
  returnNoCall.diagnostics.some((d) => d.message.includes('call がありません')),
  'return without call warns',
  returnNoCall.diagnostics,
)

const gotoSkipEval = evaluateTTL(`goto sub\nsend skipped\n:sub send 'ok'\nend`)
assert(
  gotoSkipEval.sendEntries.length === 1 && gotoSkipEval.sendEntries[0]?.payload === 'ok',
  'evaluator goto skips fallthrough; same-line label cmd runs',
  gotoSkipEval.sendEntries,
)

const callReturnEval = evaluateTTL(`msg = 'hi'\ncall sub\ngoto main_end\n:sub\nreturn\n:main_end\nsend msg`)
assert(
  callReturnEval.sendEntries.some((e) => e.payload === 'hi'),
  'evaluator return resumes after call',
  callReturnEval.sendEntries,
)

const nestedCall = evaluateTTL(
  `call outer\ngoto fin\n:outer\ncall inner\ngoto outer_end\n:inner\nsend 'inner'\nreturn\n:outer_end\nreturn\n:fin\nsend 'fin'\nend`,
)
assert(
  nestedCall.sendEntries.map((e) => e.payload).join(',') === 'inner,fin',
  'nested call/return order',
  nestedCall.sendEntries,
)

const singleLineIfGoto = evaluateTTL(`x = 1\nif x = 1 goto target\nsend 'miss'\n:target\nsend 'hit'\nend`)
assert(
  singleLineIfGoto.sendEntries.length === 1 && singleLineIfGoto.sendEntries[0]?.payload === 'hit',
  'single-line if goto',
  singleLineIfGoto.sendEntries,
)

const undefinedGotoEval = evaluateTTL(`goto missing\nsend 'x'\nend`)
assert(
  undefinedGotoEval.sendEntries.length === 0,
  'undefined goto stops evaluation',
  undefinedGotoEval.sendEntries,
)

// 公式マニュアルの send: 整数は文字コードとして、その文字を送る
assert(evaluateTTL(`send 65 66 $43`).sendEntries[0]?.payload === 'ABC', 'send integer sends the character of the code')
assert(evaluateTTL(`n = 321\nsendln 'x' n`).sendEntries[0]?.payload === 'x' + String.fromCharCode(321 & 0xff), 'send integer uses the lowest byte')
assert(
  JSON.stringify(evaluateTTL(`n = 1\nsendln 'x' n 65`).sendEntries[0]?.intVariables) === '["n"]',
  'integer variables sent as character codes are recorded (literals are not)',
)

// ifdefined は変数が定義されているかを調べるので、未定義の変数を渡しても警告しない（公式マニュアルの ifdefined）
assert(
  !analyzeTTL(`ifdefined maybe_var\nif result = 0 then\n  maybe_var = 1\nendif\n`).diagnostics.some((d) => d.message.includes('未定義の変数')),
  'ifdefined argument is not an undefined variable use',
)

// sprintf2 の引数に実行時に決まる文字列があるときも、決まっている部分を送信データに残す
{
  const sprintfPreview = evaluateTTL(`inputbox 'a' 'b'\nservice = inputstr\nsprintf2 cmd 'sudo systemctl restart %s' service\nsendln cmd\n`).sendEntries[0]
  assert(
    sprintfPreview?.payload === 'sudo systemctl restart （ユーザー入力）' && sprintfPreview.unresolved,
    'sprintf2 keeps the known part of the format with unresolved arguments',
    sprintfPreview,
  )
}

console.log('\n=== 9. CLI macro arguments ===')
const cliEval = evaluateTTL(`send param1\nsend param2\nint2str s paramcnt\nsend s`, {
  macroArgv: ['script.ttl', 'user1', 'user2'],
})
assert(cliEval.sendEntries[0]?.payload === 'script.ttl', 'param1 = argv[0]', cliEval.sendEntries[0]?.payload)
assert(cliEval.sendEntries[1]?.payload === 'user1', 'param2 = argv[1]', cliEval.sendEntries[1]?.payload)
assert(cliEval.sendEntries[2]?.payload === '3', 'paramcnt = argv.length', cliEval.sendEntries[2]?.payload)

const paramsArray = evaluateTTL(`send params[2]`, { macroArgv: ['a.ttl', 'first', 'second'] })
assert(paramsArray.sendEntries[0]?.payload === 'first', 'params[2] is second argv element', paramsArray.sendEntries[0]?.payload)

console.log('\n=== 10. drop colliding same-name files ===')
{
  const dropA = new File(['same'], 'dup.ttl', { lastModified: 1234567890 })
  const dropB = new File(['same'], 'dup.ttl', { lastModified: 1234567890 })
  const colliding = collectDropFileEntries({
    dataTransfer: {
      items: [
        { kind: 'file', getAsFile: () => dropA },
        { kind: 'file', getAsFile: () => dropB },
      ],
      files: [dropA, dropB],
    },
  } as unknown as DragEvent)
  assert(colliding.length === 2, 'distinct same-name files both kept', colliding.length)

  const same = new File(['x'], 'one.ttl', { lastModified: 1 })
  const itemsAndFilesSame = collectDropFileEntries({
    dataTransfer: {
      items: [{ kind: 'file', getAsFile: () => same }],
      files: [same],
    },
  } as unknown as DragEvent)
  assert(itemsAndFilesSame.length === 1, 'items+files same object deduped', itemsAndFilesSame.length)

  const listed = new File(['y'], 'listed.ttl', { lastModified: 2 })
  const listedAgain = new File(['y'], 'listed.ttl', { lastModified: 2 })
  const itemsThenFiles = collectDropFileEntries({
    dataTransfer: {
      items: [{ kind: 'file', getAsFile: () => listed }],
      files: [listedAgain],
    },
  } as unknown as DragEvent)
  assert(itemsThenFiles.length === 1, 'items+files same metadata deduped', itemsThenFiles.length)
}

console.log(`\n=== RESULT: ${passed} passed, ${failed} failed ===`)
process.exit(failed > 0 ? 1 : 0)
