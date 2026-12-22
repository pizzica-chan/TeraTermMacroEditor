# プロジェクトルール

このファイルと `.claude/rules/*.md` は `.cursor/rules/*.mdc`（Cursor用ルール）を Claude Code 用に変換したものです。
元の `.mdc` ファイルはそのまま残しています。Cursor 側のルールを更新した場合は、対応するファイルにも同じ内容を反映してください。

常に適用するルールはこのファイルに、対象ファイルが決まっているルールは `.claude/rules/` に置いています。
後者は frontmatter の `paths` に一致するファイルを扱うときに読み込まれます。

---

## 1. AI用ルールの保守

`.cursor/rules/*.mdc` および本ファイルの内容を適用する際、次の問題がないか確認する。

- 現在の実装・テスト・仕様と矛盾している
- 古いファイル名、コマンド、設計を参照している
- 適用範囲が広すぎる、狭すぎる、または重複している
- 必須の不変条件や回帰テストが不足している
- 複数ルール間で指示が競合している

問題を見つけた場合は、不適切なルールをそのまま機械的に適用しない。
該当箇所、問題となる理由、具体的な修正案、影響範囲をユーザーへ簡潔に申し出る。

ユーザーがルール修正を明示的に依頼していない場合、提案だけを行い、承認前に変更しない。
安全性や正確性に関わる矛盾は、作業結果とあわせて必ず報告する。

---

## 2. 分岐仮定・変数仮定の整合性

[.claude/rules/branch-assumption-consistency.md](.claude/rules/branch-assumption-consistency.md) にあります。

---

## 3. 未確定 if 内 end → 後続コードへの静的解析

[.claude/rules/conditional-if-end-static.md](.claude/rules/conditional-if-end-static.md) にあります。

---

## 4. dist の Git 管理と push 手順

push 前に dist を最新ビルドしてコミットに含める。

このプロジェクトでは `dist/` をリポジトリに含め、`file://` でのオフライン利用を可能にする。

### push する前に必ず実施

1. `npm run build` を実行して `dist/` を最新化する
2. （推奨）`npm run verify-dist-offline` でオフライン配布物を検証する
3. `dist/` の変更があればコミットに含める
4. その後に push する

### コミット時の注意

- `src/` や設定ファイルを変更した場合は、対応する `dist/` の更新も同一コミット（または直後のコミット）に含める
- `dist/` だけが古い状態での push はしない

### ビルドコマンド

```bash
npm run build
npm run verify-dist-offline
```

---

## 5. Tera Term マクロ公式ドキュメントの参照

TTL の文法・構文・コマンド仕様は Tera Term 公式マニュアル v5 を確認する。

Tera Term マクロ（TTL）の**文法・構文・コマンド仕様・実行セマンティクス**を調べる・実装する・回答する際は、記憶や推測だけに頼らず、**Tera Term 公式マニュアル v5** を確認する。

### いつ確認するか

次のような場合は、作業前または回答前に公式ドキュメントを読む。

- コマンド名、引数の個数・型、意味、戻り値（`result` 等）
- 行形式（コマンド行・代入行・ラベル行）、式、演算子、優先順位
- 変数・配列・型、文字列リテラル、コメント、エンコーディング
- 制御構文（`if` / `while` / `for` / `do` / `goto` / `include` 等）の公式な挙動
- エディタの静的解析・ドライランと実際の Tera Term 実行の差分を説明するとき

### 参照先（公式・v5）

このプロジェクトの基準は **Manual 5（英語版）** とする。`src/ttl/commandArgs.ts` も同じ版を参照している。

| 内容 | URL |
|------|-----|
| MACRO 目次 | https://teratermproject.github.io/manual/5/en/macro/ |
| TTL 言語（構文） | https://teratermproject.github.io/manual/5/en/macro/syntax/index.html |
| コマンド一覧 | https://teratermproject.github.io/manual/5/en/macro/command/ |
| 個別コマンド | `https://teratermproject.github.io/manual/5/en/macro/command/<command>.html` |

構文の詳細は `syntax/` 配下（例: `lineformats.html`, `types.html`, `expressions.html`）も参照する。

### 確認の手順

1. 上記 URL を `WebFetch` や `WebSearch` で開き、該当ページを読む
2. 複数コマンドや制御構文が絡む場合は、関連コマンドの個別ページも読む
3. 公式と本リポジトリの実装が異なる場合は、その差分を明示する

### 優先順位

1. **Tera Term 公式マニュアル v5** … TTL の正しい仕様
2. **本プロジェクトの実装・テスト・`.cursor/rules/`** … エディタ固有の静的解析・UI の挙動
3. **`samples/` や会話履歴** … 補助的な例。公式と矛盾する場合は公式を優先

### 注意

- 古い TT4 情報や第三者サイトだけを根拠にしない
- 本エディタの静的解析（`analyzer.ts` / `evaluator.ts`）や `dryRun.ts` は、実行時 Tera Term と意図的に異なる箇所がある。仕様確認は公式、エディタ挙動はプロジェクト内ルール・テストを併せて確認する
