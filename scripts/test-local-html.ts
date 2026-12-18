/**
 * ローカル版（ダウンロード用の 1 ファイルの HTML）の組み立てと、ダウンロードのリンクを出す条件
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildLocalHtml,
  canOfferLocalDownload,
  DIST_APP_SCRIPT_TAG,
  LOCAL_HTML_FILE_NAME,
} from '../src/app/localHtml.ts'
import {
  LOCAL_HTML_FILE_NAME as CHECKED_FILE_NAME,
  validateDistOfflineInvariants,
} from './dist-offline-invariants.mjs'

const INDEX_HTML = `<!doctype html>
<html lang="ja" data-theme="dark">
  <head>
    <meta charset="UTF-8" />
    <title>TTL Macro Editor</title>
    <link rel="icon" href="./favicon.ico" sizes="16x16 32x32 48x48" />
    <link rel="icon" href="./favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
    <style>#app{}</style>
  </head>
  <body>
    <div id="app"></div>
    ${DIST_APP_SCRIPT_TAG}
  </body>
</html>
`

const ICON = 'data:image/svg+xml;base64,PHN2Zy8+'

// app.js を、置き換えの特別な文字（$& $` $'）も含めてそのまま埋め込む
{
  const js = 'var a="x".replace(/x/,"$&$`$\'$$");console.log(a);'
  const html = buildLocalHtml(INDEX_HTML, js, ICON)
  assert.ok(html.includes(`<script>${js}</script>`))
  assert.ok(!html.includes(DIST_APP_SCRIPT_TAG))
  assert.ok(html.indexOf(`<script>${js}`) > html.indexOf('<div id="app"></div>'))
}

// ほかのファイルを読まないように、ファビコンを data: URI の 1 つにする
{
  const html = buildLocalHtml(INDEX_HTML, 'void 0;', ICON)
  assert.doesNotMatch(html, /(?:href|src)="\.\//)
  assert.ok(html.includes(`<link rel="icon" href="${ICON}" type="image/svg+xml" />`))
  assert.equal(html.match(/<link rel="icon"/g)?.length, 1)
  assert.equal(html.match(/<link rel="apple-touch-icon"/g), null)
}

// JS に </script や <!-- があると、script がそこで切れるので書き出さない
assert.throws(() => buildLocalHtml(INDEX_HTML, 'var s="</script>";', ICON), /<\/script/)
assert.throws(() => buildLocalHtml(INDEX_HTML, 'var s="<!--";', ICON), /<!--/)

// index.html に app.js の読み込みが無ければ書き出さない
assert.throws(() => buildLocalHtml(INDEX_HTML.replace(DIST_APP_SCRIPT_TAG, ''), 'void 0;', ICON))

// 公開しているサイト（http / https）のときだけリンクを出す
assert.equal(canOfferLocalDownload('https:', false), true)
assert.equal(canOfferLocalDownload('http:', false), true)
// ダウンロードした HTML（file://）と開発サーバーでは出さない
assert.equal(canOfferLocalDownload('file:', false), false)
assert.equal(canOfferLocalDownload('http:', true), false)

// dist の検証が調べるファイル名と、ビルドが書き出すファイル名が同じ
assert.equal(CHECKED_FILE_NAME, LOCAL_HTML_FILE_NAME)

// ローカル版が無いときと、ほかのファイルを読むときに、dist の検証が失敗する
{
  const distDir = mkdtempSync(join(tmpdir(), 'ttl-local-html-'))
  try {
    const appJs = 'void 0;'
    mkdirSync(join(distDir, 'assets'))
    writeFileSync(join(distDir, 'assets/app.js'), appJs)
    writeFileSync(join(distDir, 'index.html'), INDEX_HTML)

    assert.ok(validateDistOfflineInvariants(distDir).some((e) => e.includes('ローカル版')))

    writeFileSync(join(distDir, LOCAL_HTML_FILE_NAME), buildLocalHtml(INDEX_HTML, appJs, ICON))
    assert.deepEqual(validateDistOfflineInvariants(distDir), [])

    writeFileSync(join(distDir, LOCAL_HTML_FILE_NAME), INDEX_HTML)
    const errors = validateDistOfflineInvariants(distDir)
    assert.ok(errors.some((e) => e.includes('ほかのファイルを読み込んでいます')), errors.join('\n'))
    assert.ok(errors.some((e) => e.includes('同じ JS がそのまま埋め込まれていません')), errors.join('\n'))
  } finally {
    rmSync(distDir, { recursive: true, force: true })
  }
}

console.log('local-html: ok')
