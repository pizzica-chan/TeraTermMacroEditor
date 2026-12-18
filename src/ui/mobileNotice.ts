/**
 * スマートフォンのような狭い画面では、このエディタの表示が崩れる。
 * その画面ではパソコンのブラウザ向けであることを全面に出して知らせる。
 * 出すかどうかは style.css のメディアクエリで決めるので、画面を回して幅が変わったときも、それに合わせて出し入れする
 */

/** 「このまま使う」を押したことを覚えておく sessionStorage のキー */
export const MOBILE_NOTICE_DISMISSED_KEY = 'ttl-editor-mobile-notice-dismissed'

/** 案内を閉じたときに html 要素に付けるクラス */
export const MOBILE_NOTICE_DISMISSED_CLASS = 'mobile-notice-dismissed'

export function setupMobileNotice(doc: Document, storage: Pick<Storage, 'getItem' | 'setItem'> | null): void {
  if (readDismissed(storage)) {
    doc.documentElement.classList.add(MOBILE_NOTICE_DISMISSED_CLASS)
  }

  const notice = doc.createElement('div')
  notice.id = 'mobile-notice'
  notice.className = 'mobile-notice'
  notice.setAttribute('role', 'dialog')
  notice.setAttribute('aria-modal', 'true')
  notice.setAttribute('aria-labelledby', 'mobile-notice-title')
  notice.innerHTML = `
    <div class="mobile-notice-box">
      <h1 id="mobile-notice-title" class="mobile-notice-title">パソコンのブラウザで開いてください</h1>
      <p class="mobile-notice-text">TTL Macro Editor は、パソコンの広い画面で使う作りです。スマートフォンのような狭い画面では、表示が崩れて正しく使えません。</p>
      <button type="button" class="mobile-notice-continue">表示が崩れても、このまま使う</button>
    </div>
  `
  notice.querySelector('.mobile-notice-continue')!.addEventListener('click', () => {
    doc.documentElement.classList.add(MOBILE_NOTICE_DISMISSED_CLASS)
    try {
      storage?.setItem(MOBILE_NOTICE_DISMISSED_KEY, '1')
    } catch {
      // sessionStorage を使えないときは、開き直すとまた出す
    }
  })
  doc.body.append(notice)
}

function readDismissed(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(MOBILE_NOTICE_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}
