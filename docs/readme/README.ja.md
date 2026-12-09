<p align="left">
  <a href="https://hieplehoainghia.github.io/deciboard/">
    <img src="https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/deciboard-logo.svg" width="68" height="68" alt="Deciboard logo" />
  </a>
</p>

# deciboard

[![Deciboard MCP server](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard/badges/score.svg)](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)
[![npm version](https://img.shields.io/npm/v/deciboard.svg)](https://www.npmjs.com/package/deciboard)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

> **AI コーディングエージェント向けのビジュアル意思決定ボード。**
> ターミナル上の長い `1A, 2B, 3C` 選択テキストを読むのをやめて、実際のローカルアプリ上で UI 変更をプレビューし、アーキテクチャ図・ERD の差分を並べて比較し、ワンクリックでエージェントへ回答を返せます。

<p>
  <a href="https://hieplehoainghia.github.io/deciboard/"><strong>ブラウザで試す（インストール不要）</strong></a> &nbsp;·&nbsp;
  <a href="#1-分インストール">インストール</a> &nbsp;·&nbsp;
  <a href="#1-実アプリ上のライブ-ui--dom-プレビュー">ライブ UI プレビュー</a> &nbsp;·&nbsp;
  <a href="#2-アーキテクチャ図--erd-の差分比較compare-options">図の差分比較</a> &nbsp;·&nbsp;
  <a href="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard">Glama MCP</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <strong>日本語</strong> &nbsp;·&nbsp;
    <a href="README.vi.md">Tiếng Việt</a>
  </sub>
</p>

**Claude Code**、**Codex**、**Gemini CLI**、**Cursor**、**omp** でそのまま動作します（MCP ツール / ブロッキング CLI 対応）。

![Deciboard ライブ UI プレビュー：対象要素をハイライトし、選択肢で実ページの DOM を更新して結果をエージェントに送信](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-ui-live.gif)

> **開発背景：** Claude Code や Cursor で設計判断を行うたびに、ターミナルに長い番号付きリストが並び、UI の変化やスキーマのトレードオフを頭の中で想像する必要がありました。コードを書く前に「実際に動く画面」と「図の差分」を見て決められるように作ったのが Deciboard です。

---

## 1 分インストール

**Node.js 22+** が必要です。**npm** でのインストールを推奨します：

```sh
npm install -g deciboard
deciboard setup           # 端末内の AI エージェントを検出し、一度の確認でルール・Skill・MCP を設定
```

グローバルインストールなしで試す場合：`npx deciboard setup`。

**アップグレード**は最新版へ（npm ページ：[npmjs.com/package/deciboard](https://www.npmjs.com/package/deciboard)）。その後 `setup` をもう一度実行すると、エージェントが読むルールと Skill も更新されます（最新のものは変更されません）：

```sh
npm install -g deciboard@latest
deciboard --version       # 現在のバージョン
deciboard setup
```

`npx` なら常に最新版を取得します：`npx deciboard@latest setup`。バージョン一覧と変更点は [npm ページ](https://www.npmjs.com/package/deciboard?activeTab=versions) と [CHANGELOG.md](../../CHANGELOG.md) にあります。

### 3 コマンドで PM 共有リンクを作成

```sh
npm install -g deciboard
deciboard doctor          # Node・ビルド・各エージェント設定を確認し、不足分のコマンドを提示
deciboard example ui > round.json
deciboard open round.json --target http://127.0.0.1:3000 --share
```

ローカル開発サーバーと並べてボードを開き、一時トンネル経由の **7 日間閲覧専用リンク**（`Share: https://….trycloudflare.com/s/<token>`）を出力します。ボードを停止するとトンネルも終了します。

**クリーンなマシンで起こること**（**Node.js 22 以上**が必要。クリーンな Windows・Ubuntu・macOS で確認済み）：

1. 初回の `--share` は cloudflared を**ダウンロードする前に** `Proceed? [y/N]` と確認します（macOS 約 20 MB、Linux 38〜40 MB、Windows 56 MB）。`y` と答えてください。ファイルは `~/.deciboard/bin` に置かれ、**sha256 を検証**し、`sudo` は不要です。確認できる端末がない（エージェント、スクリプト）か `n` と答えた場合は、何もダウンロードしません。
2. `Board:`・`Public:`・`Share:` の行が表示されます。リンクなしの公開アドレスは **401**（閉鎖）を返し、リンクがあれば PM が閲覧専用でボードを開けます。
3. **新しいアドレスは開けるまで 1〜2 分かかることがあります**（新しい `trycloudflare.com` 名の DNS が反映されるまで）。開かない場合は少し待って再試行してください。
4. トンネルは http2（TCP）で動くため、UDP を遮断するネットワークでも接続できます。
5. Cloudflare はクイックトンネルを続けて作れる回数を制限します（HTTP 429）。数分待つか、`--share-cmd "<{port} を含む独自のトンネルコマンド>"` を使ってください。
6. **トンネル不要:** `deciboard share round.json --answerable` は、ボードとこのラウンドを丸ごと含む**1 つの HTML ファイル**を作ります。メールやチャットで送ってください。相手はディスクから直接ブラウザで開き（インターネット、アカウント、インストールは不要）、選んで送信を押し、小さな返信ファイルを送り返します。あなたは `deciboard receive reply.json round.json` を実行し、続けて `deciboard ask round.json --reuse` で決定を取得します。ファイルでは動作中のページ（`--target`）は表示できません。その場合は `--share` を使ってください。

詳細は[英語版 README](../../README.md) と [docs/sharing.md](../sharing.md) を参照してください。

---

## 主な機能

### 1. 実アプリ上のライブ UI & DOM プレビュー

作り物のモックではなく、`--target http://127.0.0.1:3000` で稼働中の開発アプリに直接適用します：

- **Show me** でページ上の対象要素を枠線でハイライト。
- 選択肢をクリックするとリアルタイムに DOM 操作（`setText`、`setAttr`、`addClass`、`removeClass`、`insert`、`hide`、`show`、`reorder`、`replaceWith`）を反映（React の再描画後も維持）。
- 認証が必要なページ（`--cookie`、`--header`、`--inject-cookie`）や外部共有トンネル（`--public-url`、`--public-frame-url`）に対応。
- 一致しない CSS セレクター（`unmatched`）を自動検出し、実装前にエージェントへ修正を促します。

### 2. アーキテクチャ図 & ERD の差分比較（`Compare options`）

各選択肢に `flow` または `er` 図を持たせ、**Compare options** で追加（`+`）・削除（`−`）・変更（`~`）されたノード・エッジ・カラムを一目で比較できます：

![Deciboard におけるアーキテクチャ図とデータベース ERD の差分比較](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-diagram-compare.gif)

### 3. 矛盾検知・修正リクエスト・監査ログ

- **矛盾ガード（Conflict Guard）**：互いに矛盾する選択をした場合、赤く警告して送信ボタンをブロックします。
- **項目別ステータス**：各カードで `✓ Decided`、`✎ Decided + note`、`↻ Request change` を指定可能。修正リクエストがあると `status: "revision-requested"`（終了コード `6`）を返し、実装せず対象項目のみ再提案させます。
- **自動保存と履歴管理**：`<round>.answers.json` に全履歴を記録し、`deciboard hub`、`deciboard history`、`deciboard export`（Markdown / HTML）、`deciboard share` で閲覧・共有できます。

---

## 30 秒ローカル体験

```sh
# 1. サンプル round.json を生成（architecture | database | ui）
npx deciboard example architecture > round.json

# 2. スキーマと品質チェックを実行
npx deciboard validate round.json --strict

# 3. ボードをブラウザで開く
npx deciboard open round.json --port 0 --open
```

エージェントから呼ぶ場合は 1 行のブロッキングコマンド（または MCP ツール `deciboard_present_round`）を使います：

```sh
npx deciboard ask round.json --target http://127.0.0.1:3000
```

---

## リファレンス・関連リンク

- 全 CLI オプション、終了コード仕様、React コンポーネント利用法：[English README](../../README.md)
- 詳細ドキュメント：[アーキテクチャ](../architecture.md) · [図の比較](../diagram-compare.md) · [共有とトンネル](../sharing.md) · [セキュリティ](../../SECURITY.md)
- [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.HiepLeHoaiNghia%2Fdeciboard/versions/latest) / [Glama MCP](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard) に掲載済み

## License

MIT © [HiepLeHoaiNghia](https://github.com/HiepLeHoaiNghia). 詳細は [LICENSE](../../LICENSE) を参照してください。
