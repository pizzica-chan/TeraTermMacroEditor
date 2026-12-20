import type { Token } from './tokenize'
import { tokenizeLine, stripComments } from './tokenize'
import { labelNameFromToken, normalizeLabelName } from './labels'
import { TTL_COMMANDS } from './commands'

/** Tera Term Appendix A: Too many labels */
export const MAX_LABEL_COUNT = 256

/** ネスト call の安全上限 */
export const MAX_CALL_DEPTH = 64

export function findLabelLineIndex(lines: string[], labelName: string): number {
  const key = normalizeLabelName(labelName)
  for (let i = 0; i < lines.length; i++) {
    const tokens = tokenizeLine(lines[i]!, i + 1)
    if (tokens[0]?.kind === 'label' && tokens[0].text.toLowerCase() === key) {
      return i
    }
  }
  return -1
}

export function hasThenKeyword(tokens: Token[], offset: number): boolean {
  return tokens.some(
    (t, i) => i > offset && t.kind === 'identifier' && t.text.toLowerCase() === 'then',
  )
}

/** 1行形式 if（then なしで直後にコマンド）のコマンド開始位置 */
export function findSingleLineIfTailStart(tokens: Token[], offset: number): number | null {
  if (hasThenKeyword(tokens, offset)) return null
  for (let i = offset + 1; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok?.kind === 'identifier' && TTL_COMMANDS.has(tok.text.toLowerCase())) {
      return i
    }
  }
  return findSingleLineIfAssignmentStart(tokens, offset)
}

const UNARY_OPERATORS = new Set(['-', '+', '~', '!'])
const WORD_BINARY_OPERATORS = new Set(['and', 'or', 'xor'])

/**
 * 1行形式 if の後ろに書いた代入（マニュアルの例 `if result A=0`）の始まり。
 * 条件の式が終わったあとに、変数名（配列の要素を含む）と = が続くときだけ返す
 */
function findSingleLineIfAssignmentStart(tokens: Token[], offset: number): number | null {
  let expectOperand = true
  let depth = 0
  for (let i = offset + 1; i < tokens.length; i++) {
    const tok = tokens[i]!
    if (tok.kind === 'comment') break
    const word = tok.kind === 'identifier' ? tok.text.toLowerCase() : ''
    if (tok.kind === 'operator') {
      if (tok.text === '(' || tok.text === '[') {
        depth++
        expectOperand = true
      } else if (tok.text === ')' || tok.text === ']') {
        depth--
        expectOperand = false
      } else if (!(expectOperand && UNARY_OPERATORS.has(tok.text))) {
        expectOperand = true
      }
      continue
    }
    if (word === 'not' && expectOperand) continue
    if (WORD_BINARY_OPERATORS.has(word)) {
      expectOperand = true
      continue
    }
    if (tok.kind !== 'identifier' && tok.kind !== 'number' && tok.kind !== 'string') return null
    if (!expectOperand && depth === 0) {
      return tok.kind === 'identifier' && isAssignmentTargetAt(tokens, i) ? i : null
    }
    expectOperand = false
  }
  return null
}

/** tokens[start] から `名前 =` または `名前[式] =` が始まるか */
function isAssignmentTargetAt(tokens: Token[], start: number): boolean {
  let i = start + 1
  if (tokens[i]?.kind === 'operator' && tokens[i]!.text === '[') {
    let depth = 0
    for (; i < tokens.length; i++) {
      const t = tokens[i]!
      if (t.kind !== 'operator') continue
      if (t.text === '[') depth++
      else if (t.text === ']' && --depth === 0) break
    }
    i++
  }
  const next = tokens[i]
  return next?.kind === 'operator' && (next.text === '=' || next.text === ':=')
}

/** 1行形式 if cond then cmd の条件終端とコマンド開始位置 */
export function findIfThenTailStart(
  tokens: Token[],
  offset: number,
): { condEnd: number; tailStart: number } | null {
  const thenIdx = tokens.findIndex(
    (t, i) => i > offset && t.kind === 'identifier' && t.text.toLowerCase() === 'then',
  )
  if (thenIdx < 0) return null
  for (let i = thenIdx + 1; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok?.kind === 'identifier' && TTL_COMMANDS.has(tok.text.toLowerCase())) {
      return { condEnd: thenIdx, tailStart: i }
    }
  }
  return null
}

/** goto/call のジャンプ先ラベル名を解決（定数文字列変数のみ動的対応） */
export function resolveJumpLabelName(
  token: Token | undefined,
  resolveString?: (name: string) => string | undefined,
): string | null {
  const direct = labelNameFromToken(token)
  if (!direct || !token) return direct
  if (token.kind === 'identifier' && !token.text.startsWith(':') && resolveString) {
    const fromVar = resolveString(token.text.toLowerCase())
    if (fromVar) return fromVar
  }
  return direct
}

/** goto ／ call の参照（行頭のコマンドと、単行 if の後ろのコマンド） */
export interface JumpReferences {
  /** 参照されているラベル名（先頭の ':' を除き小文字） */
  labels: Set<string>
  hasCall: boolean
  /** 定義の無い名前（文字列変数など、実行時に決まるラベル）へのジャンプがある */
  hasUnknownTarget: boolean
}

export function collectJumpReferences(source: string | string[]): JumpReferences {
  const lines = Array.isArray(source) ? source : stripComments(source)
  const defined = new Set<string>()
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const tokens = tokenizeLine(lines[lineIdx]!, lineIdx + 1)
    if (tokens[0]?.kind === 'label') defined.add(normalizeLabelName(tokens[0].text))
  }
  const refs: JumpReferences = { labels: new Set(), hasCall: false, hasUnknownTarget: false }
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const tokens = tokenizeLine(lines[lineIdx]!, lineIdx + 1)
    const offset = tokens[0]?.kind === 'label' ? 1 : 0
    let cmdIndex: number | null = offset
    const first = tokens[offset]
    if (first?.kind === 'identifier' && first.text.toLowerCase() === 'if') {
      cmdIndex = findIfThenTailStart(tokens, offset)?.tailStart ?? findSingleLineIfTailStart(tokens, offset)
    }
    if (cmdIndex === null) continue
    const cmdToken = tokens[cmdIndex]
    if (cmdToken?.kind !== 'identifier') continue
    const cmd = cmdToken.text.toLowerCase()
    if (cmd !== 'goto' && cmd !== 'call') continue
    if (cmd === 'call') refs.hasCall = true
    const name = labelNameFromToken(tokens[cmdIndex + 1])
    const normalized = name ? normalizeLabelName(name) : null
    if (normalized && defined.has(normalized)) refs.labels.add(normalized)
    else refs.hasUnknownTarget = true
  }
  return refs
}

export function sourceContainsCall(source: string | string[]): boolean {
  return collectJumpReferences(source).hasCall
}
