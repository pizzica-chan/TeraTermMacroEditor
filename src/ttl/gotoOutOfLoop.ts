/**
 * ループ（for / while / until / do）の中から、ループの外のラベルへ goto する行の警告。
 * 公式マニュアルの goto: for や while などのループを抜けるために goto は使えないので、代わりに break を使う
 */
import { collectBlockRanges } from './controlFlow'
import { collectLabelLineMap, normalizeLabelName } from './labels'
import { findIfThenTailStart, findSingleLineIfTailStart, resolveJumpLabelName } from './subroutine'
import { tokenizeLine, type Token } from './tokenize'

export const GOTO_OUT_OF_LOOP_DIAG_CODE = 'goto-out-of-loop'

export interface GotoOutOfLoopDiagnostic {
  line: number
  column: number
  endColumn: number
  message: string
  severity: 'warning'
  code: typeof GOTO_OUT_OF_LOOP_DIAG_CODE
}

/** 行の goto（単行 if の後ろの goto を含む）のコマンドのトークンの位置。goto でなければ null */
function gotoTokenIndex(tokens: Token[]): number | null {
  const offset = tokens[0]?.kind === 'label' ? 1 : 0
  const first = tokens[offset]
  if (first?.kind !== 'identifier') return null
  const cmd = first.text.toLowerCase()
  if (cmd === 'goto') return offset
  if (cmd !== 'if') return null
  const tail = findIfThenTailStart(tokens, offset)?.tailStart ?? findSingleLineIfTailStart(tokens, offset)
  if (tail === null) return null
  const tailToken = tokens[tail]
  return tailToken?.kind === 'identifier' && tailToken.text.toLowerCase() === 'goto' ? tail : null
}

export function collectGotoOutOfLoopDiagnostics(lines: string[]): GotoOutOfLoopDiagnostic[] {
  const loops = collectBlockRanges(lines.join('\n')).filter((range) => range.keyword !== 'if')
  if (loops.length === 0) return []
  const labelLines = new Map(
    [...collectLabelLineMap(lines)].map(([name, line]) => [normalizeLabelName(name), line] as const),
  )
  const diags: GotoOutOfLoopDiagnostic[] = []

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1
    const tokens = tokenizeLine(lines[i]!, lineNum)
    const gotoIndex = gotoTokenIndex(tokens)
    if (gotoIndex === null) continue
    const labelName = resolveJumpLabelName(tokens[gotoIndex + 1])
    if (!labelName) continue
    const labelLine = labelLines.get(normalizeLabelName(labelName))
    if (labelLine === undefined) continue
    // ラベルを含まない、いちばん外側のループ（抜けてしまうループ）
    const left = loops
      .filter((loop) => loop.startLine < lineNum && lineNum < loop.endLine)
      .filter((loop) => labelLine < loop.startLine || labelLine > loop.endLine)
      .sort((a, b) => a.startLine - b.startLine)[0]
    if (!left) continue
    const gotoToken = tokens[gotoIndex]!
    const target = tokens[gotoIndex + 1] ?? gotoToken
    const advice = left.keyword === 'do' ? '' : 'ループを抜けるときは break を使います。'
    diags.push({
      line: lineNum,
      column: gotoToken.column,
      endColumn: target.column + target.text.length,
      message: `goto では L${left.startLine} の ${left.keyword} のループを抜けられません（公式マニュアルの goto）。${advice}`,
      severity: 'warning',
      code: GOTO_OUT_OF_LOOP_DIAG_CODE,
    })
  }
  return diags
}
