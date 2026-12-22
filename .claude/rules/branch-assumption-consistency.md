---
paths:
  - "src/ttl/evaluator.ts"
  - "src/ttl/branchAssumptions.ts"
  - "src/ttl/variableAssumptions.ts"
  - "src/ttl/includeRefs.ts"
  - "src/ttl/commandOutputs.ts"
  - "src/ttl/analysisLimitations.ts"
  - "src/app/analysisCoordinator.ts"
  - "src/app/dryRunController.ts"
  - "src/main.ts"
  - "src/editor/branchAssumptionDecorations.ts"
  - "src/editor/variableAssumptionDecorations.ts"
  - "src/storage/sessionState.ts"
  - "src/storage/importedEnvParentKey.ts"
  - "src/ui/sidePanel.ts"
  - "src/ui/tabManager.ts"
  - "scripts/test-branch-assumptions.ts"
  - "scripts/test-variable-assumptions.ts"
---

# 分岐仮定・変数仮定の整合性

**対象ファイル:**
`src/ttl/evaluator.ts`, `src/ttl/branchAssumptions.ts`, `src/ttl/variableAssumptions.ts`,
`src/ttl/includeRefs.ts`, `src/ttl/commandOutputs.ts`, `src/ttl/analysisLimitations.ts`,
`src/app/analysisCoordinator.ts`, `src/app/dryRunController.ts`, `src/main.ts`,
`src/editor/branchAssumptionDecorations.ts`, `src/editor/variableAssumptionDecorations.ts`,
`src/storage/sessionState.ts`, `src/storage/importedEnvParentKey.ts`,
`src/ui/sidePanel.ts`, `src/ui/tabManager.ts`,
`scripts/test-branch-assumptions.ts`, `scripts/test-variable-assumptions.ts`

未確定 if/elseif と未確定変数のユーザー仮定を静的評価へ一貫反映し、実行系へ混入させない。

`branchAssumptions` は「現在のソースの行番号（1-based）→ True/False」、
`variableAssumptions` は「`${行番号}:${変数名}` → 入力テキスト」であり、
いずれも送信データ・静的な変数環境・ホバー表示だけに適用する。

## 必須の不変条件（分岐仮定）

- True は then、False は後続 elseif/else を選択し、代入・include・send を同じ経路で評価する。
- elseif の True 指定はその分岐を選ぶ指定であり、先行条件が未選択でも選択経路を確定扱いにする。
- 仮定で選択経路が確定した場合、その経路上の `end` は `stopAll`。後続 send を残さない。
- else を確定経路にできるのは、先行する全 if/elseif がリテラルまたは仮定で False と確定した場合だけ。
- 未仮定の条件が一つでも残る経路では、従来の保守的評価を維持する。
- 行番号キーを include 先へ引き継がない。同じ Lx でも別ソース。リンク先自身の仮定だけを使う。

## 必須の不変条件（変数仮定）

- 仮定は `processLine` の後（その行で生まれた未確定値は次行以降へ反映）に適用する。
- 未確定変数の収集は仮定なし評価の beforeLine / afterLine を使う（UI リストは仮定後も残す）。
- リストは未確定の根源（getdate / getenv / inputbox / random 等）だけにする。代入・連結で伝播した派生変数は出さない（根源の仮定が親 env・送信・ホバーへ伝播する）。
- `strreplace` / `strinsert` / `strconcat` 等のインプレース変換も新しい根源にしない（dest の既存未確定 ID を継承する）。
- `sprintf2` / `strcopy` / `int2str` 等の出力専用 dest は上書き前の dest から継承しない（引数側の ID だけを継承する）。
- 原因変数の内容表示は導入行時点の hint だけを使う。後続のコピー・連結（`strconcat d '_x'`、別変数への前置／後付け、include 先での同名連結）は表示に使わない。仮定は従来どおり伝播する。
- `result` / `timeout` / `param` 等のシステム変数は仮定対象にしない。
- 整数仮定は TTL 整数として解釈できない入力を保存・適用しない。
- 行番号キーを include 先へ引き継がない。リンク先自身の仮定だけを使う。
- 親の include 経路で得た変数は親 env・送信データ・ホバーへ反映する。
- include 先タブを単独表示するときは、親の include 直前 env を初期値にする（親で代入した値が内容表示に載る）。
- 同じタブを複数の親が include しているときは、前提タブで親（include 行）を選ぶ。未選択・無効な選択は `allTabs` 順の先頭を使う。選択は子タブに保存し、閉じた親への参照は消す。閉じた親のあと、表示中の子は再解析する。選択した親は送信データ・ホバー・未確定変数/分岐に使う。
- 親候補は親評価で include 直前 env がある行だけにする（`if 0` や `goto` 飛ばしは出さない。未確定 if 内は投機 `beforeLine` があれば候補にする）。
- 相互 include のサイクルは `visiting` だけで止め、`importedEnvByTab` に undefined を書かない（候補収集と解決で state を共有するため）。
- 親キーは `${親タブID}:${include行}`。閉じた親やセッション復元では `parseImportedEnvParentKey`（末尾の `:` で親タブIDを切る）を使い、prefix の `startsWith` は使わない。
- ループ include の反復別タブにはその反復の直前 env を渡す。全反復共通タブは最終反復の env でよい。ループが途中で `stopAll` した場合は、止まる反復の直前 env を使う。
- ループ include のタブ紐づけはパスキーと `@loop:L行:値` の両方を `resolveIncludeBindingTabId` で解決する（リンク判定と `importedEnv` 取得で同じ関数を使う）。

## 共通の不変条件

- フロー図と `dryRun.ts` / `dryRunController.ts` には仮定を適用しない。実行時条件と静的な仮定を混同しない。
- エディタ表示には「仮定」であることを明記し、実行結果のように見せない。
- 未確定分岐・未確定変数の入力 UI と include リンク UI は「前提」タブにまとめる（送信データ・ドライラン・フロー・変数タブには出さない）。
- 前提タブと送信データタブでは未仮定の分岐とタブ未指定 include を警告する。未確定変数は警告しない（前提タブの入力 UI は残す）。
- フローとドライラン開始時はタブ未指定 include だけを警告し、分岐・変数仮定の選択状況は参照しない。
- 未使用変数・外部宣言の診断は全親を見る。選択した親は送信データ・ホバー・未確定変数/分岐に使う。

## 実装の要点（配線）

- `analysisCoordinator.ts` … `evaluateTTL` へ `branchAssumptions` / `variableAssumptions` / `importedEnv` を渡す経路、include 解決時のリンク先仮定、limitation 収集、到達可能な複数親の `importedEnvParentKey`、`resolveImportedEnvWithParentCandidates`
- `importedEnvParentKey.ts` … 親キーの生成・解析（タブ閉じとセッション復元で共有）
- `includeRefs.ts` … `isLoopIncludeCommonTab` / `loopIncludeIterationValuesForTab`（リンク判定と importedEnv で共有）
- `evaluator.ts` … 未確定根源 ID の継承（インプレース dest のみ）、ループ内 `beforeLine` は各反復で上書き、ループ include 直前 env（`beforeIncludeByLoopKey`）
- `commandOutputs.ts` … `INDEPENDENT_OUTPUT_COMMANDS` / `isInPlaceStringCommand`
- `dryRunController.ts` … スナップショット／ドライラン開始に静的仮定を混入させない（実行時プロンプトのみ）

## 変更時の横展開確認

ブロック if、単行 if、elseif、else、ネスト、include、`end`、True/False/クリア、inputbox/getenv/random、インプレース変換、`sprintf2` の dest 上書き、原因行の内容表示、ループ反復別 include タブ、ループ途中 `stopAll` を確認する。
特に制御フロー変更では、送信データだけでなく `beforeLine` と include 後の env も確認する。

```bash
npm run test:branch-assumptions
npm run test:variable-assumptions
npm run test:conditional-end
npm run test:regression
```

回帰ケースは `scripts/test-branch-assumptions.ts` と `scripts/test-variable-assumptions.ts` に追加する。
