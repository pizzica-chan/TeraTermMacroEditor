import type { EditorInstance } from '../editor/createEditor'
import type { TextEncoding, NewlineType } from '../text/types'
import { ENCODING_LABELS, NEWLINE_LABELS } from '../text/types'
import { canOfferLocalDownload, LOCAL_HTML_FILE_NAME } from '../app/localHtml'
import { SAMPLE_MACROS } from '../app/sampleMacros'

export interface ToolbarActions {
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onThemeToggle: () => void
  onOpenOptions?: () => void
  /** サンプルのマクロを新しいタブに開く */
  onOpenSample?: (sampleId: string) => void
  onEncodingChange: (encoding: TextEncoding) => void
  onNewlineChange: (newline: NewlineType) => void
  onCloseTab?: () => void
  onGotoLine?: () => void
  onSwitchTab?: (index: number) => void
  onSwitchTabRelative?: (delta: number) => void
  onDryRunStart?: () => void
  onDryRunStop?: () => void
}

let suppressSelectChange = false

export function createToolbar(container: HTMLElement, editor: EditorInstance, actions: ToolbarActions): void {
  const localDownloadLink = canOfferLocalDownload(window.location.protocol, import.meta.env.DEV)
    ? `<a id="link-local-download" class="toolbar-link" href="./${LOCAL_HTML_FILE_NAME}" download="${LOCAL_HTML_FILE_NAME}"
         title="このエディタを 1 つの HTML ファイルとして保存します。保存したファイルをブラウザで開くと、インターネットにつながっていなくても使えます">ローカル版をダウンロード</a>`
    : ''
  container.innerHTML = `
    <div class="toolbar-left">
      <span class="app-title">TTL Macro Editor</span>
      <div class="toolbar-divider"></div>
      <button id="btn-new" title="新規 (Ctrl+N)">新規</button>
      <button id="btn-open" title="開く (Ctrl+O)">開く</button>
      <button id="btn-save" title="保存 (Ctrl+S)">保存</button>
      <label class="toolbar-select-label" title="参考になるマクロを、新しいタブに開きます">
        <span class="select-caption">サンプル</span>
        <select id="sel-sample">
          <option value="" selected>選んで開く</option>
          ${SAMPLE_MACROS.map((sample) => `<option value="${sample.id}">${sample.title}</option>`).join('')}
        </select>
      </label>
      <div class="toolbar-divider"></div>
      <button id="btn-undo" title="元に戻す (Ctrl+Z)">↶ 戻す</button>
      <button id="btn-redo" title="やり直し (Ctrl+Y)">↷ やり直し</button>
      <div class="toolbar-divider"></div>
      <button id="btn-dryrun-start" class="toolbar-dryrun-btn" title="ドライラン開始 (F5)">▶ ドライラン</button>
      <button id="btn-dryrun-stop" class="toolbar-dryrun-btn danger" title="ドライラン停止 (Shift+F5)" disabled>■ 停止</button>
    </div>
    <div class="toolbar-right">
      <label class="toolbar-select-label" title="文字コード">
        <span class="select-caption">文字コード</span>
        <select id="sel-encoding">
          <option value="UTF-8">${ENCODING_LABELS['UTF-8']}</option>
          <option value="SJIS">${ENCODING_LABELS.SJIS}</option>
        </select>
      </label>
      <label class="toolbar-select-label" title="改行コード">
        <span class="select-caption">改行</span>
        <select id="sel-newline">
          <option value="LF">${NEWLINE_LABELS.LF}</option>
          <option value="CRLF">${NEWLINE_LABELS.CRLF}</option>
          <option value="CR">${NEWLINE_LABELS.CR}</option>
        </select>
      </label>
      <div class="toolbar-divider"></div>
      ${localDownloadLink}
      <button id="btn-options" title="オプション">オプション</button>
      <button id="btn-theme" title="テーマ切替">🌙</button>
    </div>
  `

  container.querySelector('#btn-new')!.addEventListener('click', actions.onNew)
  container.querySelector('#btn-open')!.addEventListener('click', actions.onOpen)
  container.querySelector('#btn-save')!.addEventListener('click', actions.onSave)
  container.querySelector('#btn-undo')!.addEventListener('click', () => editor.undo())
  container.querySelector('#btn-redo')!.addEventListener('click', () => editor.redo())
  container.querySelector('#btn-dryrun-start')!.addEventListener('click', () => actions.onDryRunStart?.())
  container.querySelector('#btn-dryrun-stop')!.addEventListener('click', () => actions.onDryRunStop?.())
  container.querySelector('#btn-theme')!.addEventListener('click', actions.onThemeToggle)
  container.querySelector('#btn-options')!.addEventListener('click', () => actions.onOpenOptions?.())

  const sampleSelect = container.querySelector<HTMLSelectElement>('#sel-sample')!
  sampleSelect.addEventListener('change', () => {
    const sampleId = sampleSelect.value
    // 同じサンプルをもう一度選べるように、見出しの項目に戻す
    sampleSelect.value = ''
    if (sampleId) actions.onOpenSample?.(sampleId)
  })

  container.querySelector('#sel-encoding')!.addEventListener('change', (e) => {
    if (suppressSelectChange) return
    actions.onEncodingChange((e.target as HTMLSelectElement).value as TextEncoding)
  })

  container.querySelector('#sel-newline')!.addEventListener('change', (e) => {
    if (suppressSelectChange) return
    actions.onNewlineChange((e.target as HTMLSelectElement).value as NewlineType)
  })

  document.addEventListener('keydown', (e) => {
    if (
      document.querySelector('.ttl-dialog-overlay, .goto-line-overlay, .app-settings-overlay') ||
      (e.target instanceof Element && e.target.closest('[role="dialog"]'))
    ) {
      return
    }

    if (e.key === 'F5' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      if (e.shiftKey) {
        actions.onDryRunStop?.()
      } else {
        const startBtn = document.querySelector<HTMLButtonElement>('#btn-dryrun-start')
        if (!startBtn?.disabled) actions.onDryRunStart?.()
      }
      return
    }

    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'Tab') {
        e.preventDefault()
        actions.onSwitchTabRelative?.(e.shiftKey ? -1 : 1)
        return
      }

      const digit = Number(e.key)
      if (digit >= 1 && digit <= 9) {
        e.preventDefault()
        actions.onSwitchTab?.(digit - 1)
        return
      }

      switch (e.key.toLowerCase()) {
        case 'n':
          e.preventDefault()
          actions.onNew()
          break
        case 'o':
          e.preventDefault()
          actions.onOpen()
          break
        case 's':
          e.preventDefault()
          actions.onSave()
          break
        case 'w':
          e.preventDefault()
          actions.onCloseTab?.()
          break
        case 'g':
          e.preventDefault()
          actions.onGotoLine?.()
          break
        case 'z':
          if (!e.shiftKey) {
            e.preventDefault()
            editor.undo()
          }
          break
        case 'y':
          e.preventDefault()
          editor.redo()
          break
      }
    }
  })
}

export function setThemeButton(dark: boolean): void {
  const btn = document.querySelector('#btn-theme')
  if (btn) btn.textContent = dark ? '☀️' : '🌙'
}

export function setEncodingSelect(encoding: TextEncoding): void {
  const sel = document.querySelector<HTMLSelectElement>('#sel-encoding')
  if (!sel) return
  suppressSelectChange = true
  sel.value = encoding
  suppressSelectChange = false
}

export function setNewlineSelect(newline: NewlineType): void {
  const sel = document.querySelector<HTMLSelectElement>('#sel-newline')
  if (!sel) return
  suppressSelectChange = true
  sel.value = newline
  suppressSelectChange = false
}

export function setDryRunToolbarState(running: boolean): void {
  const startBtn = document.querySelector<HTMLButtonElement>('#btn-dryrun-start')
  const stopBtn = document.querySelector<HTMLButtonElement>('#btn-dryrun-stop')
  if (startBtn) startBtn.disabled = running
  if (stopBtn) stopBtn.disabled = !running
}

export function setStatusMessage(message: string): void {
  const el = document.querySelector('#status-encoding')
  if (el) el.textContent = message
}
