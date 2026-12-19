/**
 * ツールバーの「サンプル」から新しいタブに開く、参考になるマクロ。
 * コマンドの書き方と result の意味は、Tera Term のマニュアル（v5）で確かめてある。
 * https://teratermproject.github.io/manual/5/en/macro/command/
 */
export interface SampleMacro {
  /** 選んだサンプルを見分けるための名前 */
  id: string
  /** メニューに出す名前 */
  title: string
  /** 新しいタブのファイル名 */
  fileName: string
  text: string
}

export const SAMPLE_MACROS: readonly SampleMacro[] = [
  {
    id: 'ssh-login',
    title: 'SSH で接続してコマンドを送る',
    fileName: 'サンプル_SSH接続.ttl',
    text: `; SSH で接続し、プロンプトを待ってからコマンドを送る例
; パスワードは、接続するときに Tera Term の画面で入力します
; hostname と username は、使う環境に合わせて書き換えてください

hostname = '192.168.1.1'
username = 'admin'

sprintf2 command '%s /ssh /2 /auth=password /user=%s /ask4passwd' hostname username
connect command
; result が 2 のときだけ、接続できている
if result <> 2 then
  messagebox '接続できませんでした' 'エラー'
  end
endif

; プロンプト（$ か #）が出るまで、30 秒まで待つ
timeout = 30
wait '$' '#'
; 時間内に出なかったときは result が 0 になる
if result = 0 then
  messagebox 'プロンプトが出ませんでした' 'エラー'
  end
endif

sendln 'hostname'
wait '$' '#'
`,
  },
  {
    id: 'log-with-time',
    title: 'ログを日時入りのファイル名で取る',
    fileName: 'サンプル_ログ取得.ttl',
    text: `; 日付と時刻をファイル名に入れて、ログを取る例
; ログは、マクロの作業フォルダに保存します

getdir dir
gettime timestr '%Y%m%d-%H%M%S'
sprintf2 logfile '%s\\log_%s.txt' dir timestr

logopen logfile 0 0
; 開けなかったときは result が 1 になる
if result <> 0 then
  messagebox 'ログのファイルを開けませんでした' 'エラー'
  end
endif

timeout = 10
sendln 'uname -a'
wait '$' '#'
sendln 'df -h'
wait '$' '#'

logclose
messagebox logfile 'ログを保存しました'
`,
  },
  {
    id: 'command-list',
    title: '決めたコマンドを順に実行する',
    fileName: 'サンプル_コマンドの一覧.ttl',
    text: `; 配列に入れておいたコマンドを、上から順に実行する例

strdim commands 3
commands[0] = 'hostname'
commands[1] = 'uptime'
commands[2] = 'df -h'

timeout = 10
; for は、i が 2 のときも実行する
for i 0 2
  ; 前のコマンドの出力が残っていても、次の wait で読まないようにする
  flushrecv
  sendln commands[i]
  wait '$' '#'
  if result = 0 then
    messagebox commands[i] 'プロンプトが戻りませんでした'
    end
  endif
next
`,
  },
  {
    id: 'host-list',
    title: 'ファイルのホスト名を順に処理する',
    fileName: 'サンプル_ホストの一覧.ttl',
    text: `; ファイルに 1 行ずつ書いたホスト名を読み、順に ping を送る例
; hosts.txt は、マクロの作業フォルダに置いてください

; 4 つ目の 1 は、読むだけで開く指定
fileopen fh 'hosts.txt' 0 1
if fh = -1 then
  messagebox 'hosts.txt を開けませんでした' 'エラー'
  end
endif

timeout = 30
while 1
  filereadln fh host
  ; ファイルの終わりまで読んだときは result が 1 になる
  eof = result
  ; 空の行は飛ばす
  strlen host
  if result > 0 then
    sprintf2 command 'ping -c 3 %s' host
    sendln command
    wait '$' '#'
  endif
  if eof = 1 then
    break
  endif
endwhile

fileclose fh
`,
  },
  {
    id: 'confirm',
    title: '実行する前に確かめる',
    fileName: 'サンプル_実行前の確認.ttl',
    text: `; サービスの名前を入力してもらい、実行する前に確かめる例

inputbox '再起動するサービスの名前を入力してください' 'サービスの再起動' 'httpd'
service = inputstr

sprintf2 message '%s を再起動します。続けますか？' service
yesnobox message '確認'
; 「いいえ」を押したときは result が 0 になる
if result = 0 then
  messagebox '再起動をやめました' 'サービスの再起動'
  end
endif

timeout = 30
sprintf2 command 'sudo systemctl restart %s' service
sendln command
; sudo がパスワードを聞いてきたときは、3 つ目の文字列に当たり、result が 3 になる
wait '$' '#' 'password'
if result = 3 then
  passwordbox 'sudo のパスワードを入力してください' '確認'
  sendln inputstr
  wait '$' '#'
endif
`,
  },
]

export function findSampleMacro(id: string): SampleMacro | undefined {
  return SAMPLE_MACROS.find((sample) => sample.id === id)
}
