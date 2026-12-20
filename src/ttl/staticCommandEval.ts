import type { Token } from './tokenize'
import { formatTtlSprintf, type SprintfArg } from './ttlSprintf'

export interface StaticValueContext {
  tokenAt(rel: number): Token | undefined
  resolveString(rel: number): string | undefined
  resolveInt(rel: number): number | undefined
  /** 第 rel 引数の変数に格納済みの文字列（in-place 系コマンド用） */
  resolveInPlaceVar(rel: number): string | undefined
  /** 第 rel 引数から始まる隣接連結文字列（'a'#13 等） */
  resolveGroupedString(rel: number): string | undefined
  /** groupmatchstr 等の既知システム文字列（未設定は ''、実行時依存は undefined） */
  resolveSystemString?(name: string): string | undefined
}

export interface StaticStringResult {
  destIndex: number
  value: string
}

export interface StaticIntResult {
  destIndex: number
  value: number
}

export interface StaticStr2intResult {
  destIndex: number
  value: number
  result: 0 | 1
}

/** sprintf2 / sprintf の静的評価結果 */
export interface StaticSprintfResult {
  /** sprintf2 の格納先トークン index。sprintf は inputstr なので省略 */
  destIndex?: number
  value: string
  /** 0=成功 / 1=書式なし / 2=不正書式 / 3=不正引数 / 4=不正な宛先(sprintf2) */
  result: 0 | 1 | 2 | 3 | 4
}

function utf8Bytes(s: string): Uint8Array {
  return new TextEncoder().encode(s)
}

function fromUtf8Bytes(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

/** strcopy / strremove 等: UTF-8 バイト位置（1 始まり）で部分文字列を切り出す */
export function computeStrcopySubstring(
  source: string,
  position1Based: number,
  length: number,
): string {
  if (length <= 0 || position1Based < 1) return ''
  const bytes = utf8Bytes(source)
  const start = position1Based - 1
  if (start >= bytes.length) return ''
  return fromUtf8Bytes(bytes.slice(start, start + length))
}

export function computeStrinsert(
  base: string,
  position1Based: number,
  insert: string,
): string | undefined {
  const bytes = utf8Bytes(base)
  const insertBytes = utf8Bytes(insert)
  if (position1Based < 1 || position1Based > bytes.length + 1) return undefined
  const idx = position1Based - 1
  const out = new Uint8Array(bytes.length + insertBytes.length)
  out.set(bytes.subarray(0, idx), 0)
  out.set(insertBytes, idx)
  out.set(bytes.subarray(idx), idx + insertBytes.length)
  return fromUtf8Bytes(out)
}

export function computeStrremove(
  base: string,
  position1Based: number,
  length: number,
): string | undefined {
  if (length <= 0 || position1Based < 1) return undefined
  const bytes = utf8Bytes(base)
  const start = position1Based - 1
  if (start + length > bytes.length) return undefined
  const out = new Uint8Array(bytes.length - length)
  out.set(bytes.subarray(0, start), 0)
  out.set(bytes.subarray(start + length), start)
  return fromUtf8Bytes(out)
}

export function computeStrtrim(base: string, trimChars: string): string {
  const trimSet = new Set(trimChars)
  let start = 0
  let end = base.length
  while (start < end && trimSet.has(base[start]!)) start++
  while (end > start && trimSet.has(base[end - 1]!)) end--
  return base.slice(start, end)
}

/** strspecial: `\` `\n` `\t` を展開 */
export function computeStrspecial(source: string): string {
  let result = ''
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (c === '\\' && i + 1 < source.length) {
      const next = source[i + 1]!
      if (next === 'n') {
        result += '\n'
        i++
      } else if (next === 't') {
        result += '\t'
        i++
      } else if (next === '\\') {
        result += '\\'
        i++
      } else {
        result += c
      }
    } else {
      result += c
    }
  }
  return result
}

function toUint32(value: number): number {
  return value >>> 0
}

/** rotateleft: 32bit 循環左シフト */
export function computeRotateLeft(value: number, count: number): number {
  const n = count & 31
  const v = toUint32(value)
  return ((v << n) | (v >>> (32 - n))) >>> 0
}

/** rotateright: 32bit 循環右シフト */
export function computeRotateRight(value: number, count: number): number {
  const n = count & 31
  const v = toUint32(value)
  return ((v >>> n) | (v << (32 - n))) >>> 0
}

export function computeMakepath(dir: string, name: string): string {
  if (dir.length === 0) return name
  const last = dir[dir.length - 1]
  if (last === '\\' || last === '/') return dir + name
  return `${dir}\\${name}`
}

export function computeBasename(path: string): string {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  return i === -1 ? path : path.slice(i + 1)
}

export function computeDirname(path: string): string {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  return i === -1 ? '' : path.slice(0, i)
}

export function computeCode2str(code: number): string {
  if (code === 0) return ''
  const bytes: number[] = []
  let n = code >>> 0
  while (n > 0) {
    bytes.unshift(n & 0xff)
    n >>>= 8
  }
  return fromUtf8Bytes(new Uint8Array(bytes))
}

export function computeStr2code(source: string): number {
  const bytes = utf8Bytes(source)
  const take = bytes.slice(Math.max(0, bytes.length - 4))
  let val = 0
  for (const b of take) {
    val = val * 256 + b
  }
  return val
}

/** strcompare: UTF-8 バイト列の辞書順比較（Tera Term の result: -1 / 0 / 1） */
export function computeStrcompare(a: string, b: string): number {
  const ab = utf8Bytes(a)
  const bb = utf8Bytes(b)
  const len = Math.min(ab.length, bb.length)
  for (let i = 0; i < len; i++) {
    if (ab[i]! < bb[i]!) return -1
    if (ab[i]! > bb[i]!) return 1
  }
  if (ab.length < bb.length) return -1
  if (ab.length > bb.length) return 1
  return 0
}

/** strlen / strlength: UTF-8 バイト長 */
export function computeStrlen(text: string): number {
  return utf8Bytes(text).length
}

/** strscan: 部分文字列の 1-origin バイト位置（見つからなければ 0） */
export function computeStrscan(haystack: string, needle: string): number {
  if (needle.length === 0) return 0
  const h = utf8Bytes(haystack)
  const n = utf8Bytes(needle)
  if (n.length === 0 || h.length < n.length) return 0
  outer: for (let i = 0; i <= h.length - n.length; i++) {
    for (let j = 0; j < n.length; j++) {
      if (h[i + j] !== n[j]) continue outer
    }
    return i + 1
  }
  return 0
}

export type IfdefinedTypeCode = 0 | 1 | 3 | 4 | 5 | 6

export interface IfdefinedLookup {
  isLabel(name: string): boolean
  /** 未定義は 0 */
  varType(name: string): IfdefinedTypeCode
}

function normalizeIfdefinedName(name: string): string {
  return name.replace(/^:/, '').toLowerCase()
}

/** ifdefined: 変数・ラベルの型コード（Tera Term v5） */
export function computeIfdefined(varName: string, lookup: IfdefinedLookup): IfdefinedTypeCode {
  const key = normalizeIfdefinedName(varName)
  if (lookup.isLabel(key)) return 4
  return lookup.varType(key)
}

export function parseStr2int(source: string): number | undefined {
  const t = source.trim()
  if (t.length === 0) return undefined
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t.slice(2), 16)
  if (/^\$[0-9a-f]+$/i.test(t)) return parseInt(t.slice(1), 16)
  const m = t.match(/^-?\d+/)
  if (!m) return undefined
  return Number(m[0])
}

export function computeChecksum8(source: string): number {
  const bytes = utf8Bytes(source)
  let sum = 0
  for (const b of bytes) sum = (sum + b) & 0xff
  return sum
}

export function computeChecksum16(source: string): number {
  const bytes = utf8Bytes(source)
  let sum = 0
  for (const b of bytes) sum = (sum + b) & 0xffff
  return sum
}

export function computeChecksum32(source: string): number {
  const bytes = utf8Bytes(source)
  let sum = 0
  for (const b of bytes) sum = (sum + b) >>> 0
  return sum >>> 0
}

/** CRC-16-CCITT（Manual 5 crc16 の C 実装と同じ） */
export function computeCrc16(source: string): number {
  const bytes = utf8Bytes(source)
  const CRC16POLY2 = 0x8408
  let r = 0xffff
  for (const b of bytes) {
    r ^= b
    for (let j = 0; j < 8; j++) {
      if (r & 1) r = (r >>> 1) ^ CRC16POLY2
      else r >>>= 1
    }
  }
  return (r ^ 0xffff) & 0xffff
}

/** CRC-32 Ethernet FCS（Manual 5 crc32 の C 実装と同じ） */
export function computeCrc32(source: string): number {
  const bytes = utf8Bytes(source)
  const CRC32POLY2 = 0xedb88320
  let r = 0xffffffff
  for (const b of bytes) {
    r ^= b
    for (let j = 0; j < 8; j++) {
      if (r & 1) r = (r >>> 1) ^ CRC32POLY2
      else r >>>= 1
    }
  }
  return (r ^ 0xffffffff) >>> 0
}

function splitByDelimiterChar(source: string, delimiter: string): string[] {
  if (delimiter.length === 0) return [source]
  const ch = delimiter[0]!
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < source.length; i++) {
    if (source[i] === ch) {
      parts.push(source.slice(start, i))
      start = i + 1
    }
  }
  parts.push(source.slice(start))
  return parts
}

export interface StrsplitResult {
  groups: string[]
  result: number
}

/**
 * strsplit の分割（groupmatchstr1..9 用）。
 * @see https://teratermproject.github.io/manual/5/en/macro/command/strsplit.html
 */
export function computeStrsplit(source: string, separator: string, count?: number): StrsplitResult {
  const maxSlots = 9
  const allParts = splitByDelimiterChar(source, separator)
  const groups = Array<string>(maxSlots).fill('')

  if (count === undefined) {
    if (allParts.length <= maxSlots) {
      for (let i = 0; i < allParts.length; i++) groups[i] = allParts[i]!
      return { groups, result: allParts.length }
    }
    for (let i = 0; i < maxSlots; i++) groups[i] = allParts[i]!
    return { groups, result: 10 }
  }

  const limit = Math.min(Math.max(count, 1), maxSlots)
  if (allParts.length <= limit) {
    for (let i = 0; i < allParts.length; i++) groups[i] = allParts[i]!
    return { groups, result: allParts.length }
  }
  for (let i = 0; i < limit - 1; i++) groups[i] = allParts[i]!
  const delimChar = separator.length > 0 ? separator[0]! : ''
  groups[limit - 1] = allParts.slice(limit - 1).join(delimChar)
  return { groups, result: limit }
}

export function computeStrjoin(segments: string[], separator: string): string {
  return segments.join(separator)
}

function simpleRegexToLiteral(pattern: string): string | null {
  let result = ''
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!
    if (ch === '\\') {
      if (i + 1 >= pattern.length) return null
      result += pattern[++i]
      continue
    }
    if ('.*+?[](){}|^$'.includes(ch)) return null
    result += ch
  }
  return result
}

export function computeStrreplaceLiteral(
  base: string,
  position1Based: number,
  pattern: string,
  replacement: string,
): string | undefined {
  const literal = simpleRegexToLiteral(pattern)
  if (literal === null) return undefined
  if (position1Based < 1) return undefined
  const bytes = utf8Bytes(base)
  const start = position1Based - 1
  if (start > bytes.length) return undefined
  const tail = fromUtf8Bytes(bytes.slice(start))
  const idx = tail.indexOf(literal)
  if (idx < 0) return undefined
  const abs = start + utf8Bytes(tail.slice(0, idx)).length
  const before = fromUtf8Bytes(bytes.slice(0, abs))
  const afterStart = abs + utf8Bytes(literal).length
  const after = fromUtf8Bytes(bytes.slice(afterStart))
  return before + replacement + after
}

function destIdentifier(ctx: StaticValueContext, offset: number, rel: number): number | undefined {
  const tok = ctx.tokenAt(rel)
  if (tok?.kind !== 'identifier') return undefined
  return offset + rel
}

export function tryStaticStringCommand(
  cmd: string,
  offset: number,
  ctx: StaticValueContext,
): StaticStringResult | undefined {
  const lower = cmd.toLowerCase()

  switch (lower) {
    case 'int2str': {
      const n = ctx.resolveInt(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (n === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: String(n) }
    }
    case 'code2str': {
      const code = ctx.resolveInt(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (code === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeCode2str(code) }
    }
    case 'tolower': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: src.toLowerCase() }
    }
    case 'toupper': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: src.toUpperCase() }
    }
    case 'strconcat': {
      const base = ctx.resolveInPlaceVar(1)
      const append = ctx.resolveGroupedString(2) ?? ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (base === undefined || append === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: base + append }
    }
    case 'makepath': {
      const dir = ctx.resolveString(2)
      const name = ctx.resolveString(3)
      const dest = destIdentifier(ctx, offset, 1)
      if (dir === undefined || name === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeMakepath(dir, name) }
    }
    case 'basename': {
      const path = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (path === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeBasename(path) }
    }
    case 'dirname': {
      const path = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (path === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeDirname(path) }
    }
    case 'strcopy': {
      const source = ctx.resolveString(1)
      const position = ctx.resolveInt(2)
      const length = ctx.resolveInt(3)
      const dest = destIdentifier(ctx, offset, 4)
      if (source === undefined || position === undefined || length === undefined || dest === undefined) {
        return undefined
      }
      return { destIndex: dest, value: computeStrcopySubstring(source, position, length) }
    }
    case 'strinsert': {
      const base = ctx.resolveInPlaceVar(1)
      const index = ctx.resolveInt(2)
      const insert = ctx.resolveString(3)
      const dest = destIdentifier(ctx, offset, 1)
      if (base === undefined || index === undefined || insert === undefined || dest === undefined) {
        return undefined
      }
      const value = computeStrinsert(base, index, insert)
      if (value === undefined) return undefined
      return { destIndex: dest, value }
    }
    case 'strremove': {
      const base = ctx.resolveInPlaceVar(1)
      const index = ctx.resolveInt(2)
      const length = ctx.resolveInt(3)
      const dest = destIdentifier(ctx, offset, 1)
      if (base === undefined || index === undefined || length === undefined || dest === undefined) {
        return undefined
      }
      const value = computeStrremove(base, index, length)
      if (value === undefined) return undefined
      return { destIndex: dest, value }
    }
    case 'strtrim': {
      const base = ctx.resolveInPlaceVar(1)
      const trimChars = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (base === undefined || trimChars === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeStrtrim(base, trimChars) }
    }
    case 'strspecial': {
      const dest = destIdentifier(ctx, offset, 1)
      if (dest === undefined) return undefined
      const source =
        ctx.tokenAt(2) !== undefined
          ? (ctx.resolveGroupedString(2) ?? ctx.resolveString(2))
          : ctx.resolveInPlaceVar(1)
      if (source === undefined) return undefined
      return { destIndex: dest, value: computeStrspecial(source) }
    }
    case 'strreplace': {
      const base = ctx.resolveInPlaceVar(1)
      const index = ctx.resolveInt(2)
      const pattern = ctx.resolveString(3)
      const replacement = ctx.resolveString(4)
      const dest = destIdentifier(ctx, offset, 1)
      if (
        base === undefined ||
        index === undefined ||
        pattern === undefined ||
        replacement === undefined ||
        dest === undefined
      ) {
        return undefined
      }
      const value = computeStrreplaceLiteral(base, index, pattern, replacement)
      if (value === undefined) return undefined
      return { destIndex: dest, value }
    }
    case 'strjoin': {
      const separator = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (separator === undefined || dest === undefined || !ctx.resolveSystemString) return undefined
      const countTok = ctx.tokenAt(3)
      const count = countTok ? ctx.resolveInt(3) : undefined
      if (countTok && count === undefined) return undefined
      const n = count !== undefined ? Math.min(Math.max(count, 1), 9) : 9
      const segments: string[] = []
      for (let i = 1; i <= n; i++) {
        const seg = ctx.resolveSystemString(`groupmatchstr${i}`)
        if (seg === undefined) return undefined
        segments.push(seg)
      }
      return { destIndex: dest, value: computeStrjoin(segments, separator) }
    }
    default:
      return undefined
  }
}

export function tryStaticIntegerCommand(
  cmd: string,
  offset: number,
  ctx: StaticValueContext,
): StaticIntResult | undefined {
  const lower = cmd.toLowerCase()

  switch (lower) {
    case 'str2int':
      return undefined
    case 'str2code': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeStr2code(src) }
    }
    case 'checksum8': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeChecksum8(src) }
    }
    case 'checksum16': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeChecksum16(src) }
    }
    case 'checksum32': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeChecksum32(src) }
    }
    case 'crc16': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeCrc16(src) }
    }
    case 'crc32': {
      const src = ctx.resolveString(2)
      const dest = destIdentifier(ctx, offset, 1)
      if (src === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeCrc32(src) }
    }
    case 'rotateleft': {
      const value = ctx.resolveInt(2)
      const count = ctx.resolveInt(3)
      const dest = destIdentifier(ctx, offset, 1)
      if (value === undefined || count === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeRotateLeft(value, count) }
    }
    case 'rotateright': {
      const value = ctx.resolveInt(2)
      const count = ctx.resolveInt(3)
      const dest = destIdentifier(ctx, offset, 1)
      if (value === undefined || count === undefined || dest === undefined) return undefined
      return { destIndex: dest, value: computeRotateRight(value, count) }
    }
    default:
      return undefined
  }
}

export function tryStaticStrsplitCommand(
  cmd: string,
  ctx: StaticValueContext,
): StrsplitResult | undefined {
  if (cmd.toLowerCase() !== 'strsplit') return undefined
  const source = ctx.resolveString(1)
  const separator = ctx.resolveString(2)
  if (source === undefined || separator === undefined) return undefined
  const countTok = ctx.tokenAt(3)
  const count = countTok ? ctx.resolveInt(3) : undefined
  if (countTok && count === undefined) return undefined
  return computeStrsplit(source, separator, count)
}

export function tryStaticStr2intCommand(
  cmd: string,
  offset: number,
  ctx: StaticValueContext,
): StaticStr2intResult | undefined {
  if (cmd.toLowerCase() !== 'str2int') return undefined
  const src = ctx.resolveString(2)
  const dest = destIdentifier(ctx, offset, 1)
  if (src === undefined || dest === undefined) return undefined
  const value = parseStr2int(src)
  if (value !== undefined) return { destIndex: dest, value, result: 1 }
  return { destIndex: dest, value: 0, result: 0 }
}

/**
 * sprintf2 / sprintf の引数を先頭から静的に解決する。
 * どれか未解決なら undefined。
 */
function collectSprintfArgs(
  ctx: StaticValueContext,
  startRel: number,
  placeholder?: (rel: number) => string | undefined,
): SprintfArg[] | undefined {
  const args: SprintfArg[] = []
  let rel = startRel
  while (true) {
    const tok = ctx.tokenAt(rel)
    if (!tok) break

    if (tok.kind === 'number') {
      const n = ctx.resolveInt(rel)
      if (n === undefined) return undefined
      args.push({ kind: 'int', value: n })
      rel += 1
      continue
    }

    if (tok.kind === 'identifier') {
      // 隣接連結の先頭が識別子の場合は grouped 文字列を試す
      const groupedEnd = endOfGroupedRel(ctx, rel)
      if (groupedEnd !== undefined && groupedEnd > rel + 1) {
        const s = ctx.resolveGroupedString(rel)
        if (s === undefined) return undefined
        args.push({ kind: 'str', value: s })
        rel = groupedEnd
        continue
      }
      const n = ctx.resolveInt(rel)
      if (n !== undefined) {
        args.push({ kind: 'int', value: n })
        rel += 1
        continue
      }
      const s = ctx.resolveString(rel) ?? placeholder?.(rel)
      if (s !== undefined) {
        args.push({ kind: 'str', value: s })
        rel += 1
        continue
      }
      return undefined
    }

    if (tok.kind === 'string' || tok.text === '#') {
      const s = ctx.resolveGroupedString(rel) ?? ctx.resolveString(rel)
      if (s === undefined) return undefined
      const end = endOfGroupedRel(ctx, rel)
      if (end === undefined) return undefined
      args.push({ kind: 'str', value: s })
      rel = end
      continue
    }

    return undefined
  }
  return args
}

function tokenGapBetween(prev: Token, cur: Token): boolean {
  return cur.column > prev.column + prev.text.length
}

/** StaticValueContext 上で consumeOperand 相当 */
function consumeOperandRel(ctx: StaticValueContext, i: number): number | null {
  const tok = ctx.tokenAt(i)
  if (!tok) return null
  if (tok.text === '#' && ctx.tokenAt(i + 1)?.kind === 'number') return i + 2
  if (tok.kind === 'string' || tok.kind === 'number') return i + 1
  if (tok.kind === 'identifier') {
    if (ctx.tokenAt(i + 1)?.text === '[' && ctx.tokenAt(i + 2) && ctx.tokenAt(i + 3)?.text === ']') {
      return i + 4
    }
    return i + 1
  }
  return null
}

/** 隣接連結を含む 1 論理引数の終端 rel（排他） */
function endOfGroupedRel(ctx: StaticValueContext, start: number): number | undefined {
  let i = start
  let consumed = false
  let prev: Token | undefined
  while (true) {
    const tok = ctx.tokenAt(i)
    if (!tok) break
    if (consumed && prev && tokenGapBetween(prev, tok)) break
    const next = consumeOperandRel(ctx, i)
    if (next === null) break
    prev = ctx.tokenAt(next - 1) ?? tok
    consumed = true
    i = next
  }
  return consumed ? i : undefined
}

function resolveFormatAt(
  ctx: StaticValueContext,
  startRel: number,
): { value: string; nextRel: number } | undefined {
  const value = ctx.resolveGroupedString(startRel) ?? ctx.resolveString(startRel)
  if (value === undefined) return undefined
  const nextRel = endOfGroupedRel(ctx, startRel)
  if (nextRel === undefined) return undefined
  return { value, nextRel }
}

/**
 * sprintf2 strvar FORMAT [ARGUMENT ...]
 * sprintf FORMAT [ARGUMENT ...] → inputstr
 * @see https://teratermproject.github.io/manual/5/en/macro/command/sprintf2.html
 */
export function tryStaticSprintfCommand(
  cmd: string,
  offset: number,
  ctx: StaticValueContext,
): StaticSprintfResult | undefined {
  const lower = cmd.toLowerCase()
  if (lower !== 'sprintf2' && lower !== 'sprintf') return undefined

  if (lower === 'sprintf2') {
    const destTok = ctx.tokenAt(1)
    const dest = destIdentifier(ctx, offset, 1)
    // 第1引数があるが識別子でない → 公式 result=4（引数解決可否に依存しない）
    if (destTok && dest === undefined) {
      return { value: '', result: 4 }
    }
    if (dest === undefined) return undefined

    const format = resolveFormatAt(ctx, 2)
    if (!format) return undefined
    const args = collectSprintfArgs(ctx, format.nextRel)
    if (args === undefined) return undefined
    const outcome = formatTtlSprintf(format.value, args)
    return { destIndex: dest, value: outcome.value, result: outcome.result }
  }

  // sprintf FORMAT [ARGUMENT ...] → inputstr
  const format = resolveFormatAt(ctx, 1)
  if (!format) return undefined
  const args = collectSprintfArgs(ctx, format.nextRel)
  if (args === undefined) return undefined
  const outcome = formatTtlSprintf(format.value, args)
  return { value: outcome.value, result: outcome.result }
}

/**
 * sprintf2 の引数に実行時に決まる文字列があるときの、送信データとホバーに出す見本。
 * 決まらない引数（識別子 1 つ）を placeholder の文字（（ユーザー入力） など）に置き換えて書式に当てはめる。
 * 書式か、置き換えられない引数があるときと、書式の誤りになるとき（%d に置き換えた文字を渡すなど）は undefined
 */
export function previewSprintf2(
  ctx: StaticValueContext,
  placeholder: (rel: number) => string | undefined,
  cmd: 'sprintf' | 'sprintf2' = 'sprintf2',
): string | undefined {
  // sprintf2 <strvar> <format> …、sprintf <format> …（結果は inputstr）
  if (cmd === 'sprintf2' && ctx.tokenAt(1)?.kind !== 'identifier') return undefined
  const format = resolveFormatAt(ctx, cmd === 'sprintf2' ? 2 : 1)
  if (!format) return undefined
  const args = collectSprintfArgs(ctx, format.nextRel, placeholder)
  if (args === undefined) return undefined
  const outcome = formatTtlSprintf(format.value, args)
  return outcome.result === 0 ? outcome.value : undefined
}

/** result のみを更新するコマンド（strcompare / strlen 等） */
export function tryStaticResultCommand(
  cmd: string,
  ctx: StaticValueContext,
  options?: { ifdefined?: IfdefinedLookup; ifdefinedName?: string },
): number | undefined {
  const lower = cmd.toLowerCase()
  switch (lower) {
    case 'strcompare': {
      const a = ctx.resolveString(1)
      const b = ctx.resolveString(2)
      if (a === undefined || b === undefined) return undefined
      return computeStrcompare(a, b)
    }
    case 'strlen':
    case 'strlength': {
      const text = ctx.resolveString(1)
      if (text === undefined) return undefined
      return computeStrlen(text)
    }
    case 'strscan': {
      const haystack = ctx.resolveString(1)
      const needle = ctx.resolveString(2)
      if (haystack === undefined || needle === undefined) return undefined
      return computeStrscan(haystack, needle)
    }
    case 'ifdefined': {
      const lookup = options?.ifdefined
      const name = options?.ifdefinedName ?? ctx.tokenAt(1)?.text
      if (!lookup || !name) return undefined
      return computeIfdefined(name, lookup)
    }
    default:
      return undefined
  }
}
