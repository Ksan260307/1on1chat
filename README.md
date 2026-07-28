# ☁ 1 on 1 Cloud Chat

いま同じアプリを開いている誰か一人とランダムにマッチングして、1対1で会話する Web アプリです。
送信したメッセージは**もこもこの雲**になり、画面下からふわふわと空へのぼって消えていきます。
くすみカラーのシンプルで扱いやすい UI。**オンライン対応**で、URL を開くだけで別デバイスの人とも繋がれます。

- **フロントエンド** … GitHub Pages（静的配信）
- **バックエンド（マッチング/中継）** … Deno Deploy（WebSocket）

## 主な機能

- **1対1ランダムマッチング** — 「マッチング」ボタンで、待機中の別ユーザーと自動接続
- **プロフィール設定** — 名前（20文字）＋一言コメント（50文字）、名前から自動生成される SVG アバター、`localStorage` 保存
- **雲チャット** — テキスト/画像がもこもこの雲になり、下から上へゆっくり上昇して画面外へ消える
  - 役割で色分け：自分テキスト＝**ダスティブルー** / 相手テキスト＝**くすみピンク** / 自分画像＝**セージグリーン** / 相手画像＝**ベージュ**
- **雲のドラッグ** — 雲をタップ/クリックで掴んで移動（掴んでいる間は上昇停止し、⏸バッジ表示）
- **画像送信** — 送信前に最大480px・JPEG品質0.6へ自動圧縮（サーバー側でも上限チェック）
- **コンソール** — 会話ログを時刻付きで蓄積、表示/非表示、クリア、`Logs` トグルで記録の一時停止
- **二人表示ヘッダー / 切断通知** — マッチング相手を表示、退出・切断を自動検知

---

## ローカルで動かす

```bash
npm install
npm start
```

`http://localhost:3000` を **2つのタブ**で開き、両方で「マッチング」を押すと繋がります。
（ローカルでは `config.js` が空でも同一オリジンに繋がるのでそのまま動きます。）

Deno で動かす場合：

```bash
deno task start
```

## テスト

```bash
npm test
```

Node.js 内蔵の `node:test` で、フロント・バック両方を網羅的にテストします（全58ケース）。

| テストファイル | 対象 | 内容 |
| --- | --- | --- |
| `test/matchmaker.test.js` | バック（純粋ロジック） | キュー投入・ペアリング・自己マッチ防止・キャンセル・退出・複数ペア・部屋ID一意性 |
| `test/server.test.js` | バック（WebSocket統合） | 実接続のマッチング・チャット/画像/hello中継・自分へ非エコー・退出/切断通知・キャンセル・ペア間非干渉・静的配信・パストラバーサル拒否・不正入力耐性・リレー整形 |
| `test/core.test.js` | フロント（純粋ロジック） | HTMLエスケープ・アバター・画像リサイズ・プロフィール検証/保存・雲物理・チャットクライアント状態機械の全遷移 |
| `test/ui.test.js` | フロント（DOM / jsdom） | 雲要素生成・4役割カラー・画像＋キャプション・XSSエスケープ・コンソールログ・SVGアバター生成 |

---

## 公開する（GitHub Pages + Deno Deploy）

### 1. リポジトリを用意
このプロジェクトを GitHub リポジトリに push します。

### 2. バックエンドを Deno Deploy に公開
1. <https://dash.deno.com> にログイン → **New Project**
2. この GitHub リポジトリを連携
3. **Entry point** を `server/deno_server.ts` に設定してデプロイ
4. 発行された URL（例 `https://xxxx.deno.dev`）を控える
   → WebSocket URL は `wss://xxxx.deno.dev`

> Deno Deploy は WebSocket 対応・無料・コールドスタートなし。`matchmaker.js` / `relay.js` を
> Node 版サーバーと共有しているため、ロジックは同一です。

### 3. フロントに接続先を設定
[`docs/config.js`](docs/config.js) を編集：

```js
window.CLOUDCHAT_SERVER = "wss://xxxx.deno.dev"; // ← 手順2の URL
```

コミットして push します。

### 4. GitHub Pages を有効化
リポジトリの **Settings → Pages** で
- **Source**: `Deploy from a branch`
- **Branch**: `main` / `/docs`

を選ぶと、`https://<ユーザー名>.github.io/<リポジトリ名>/` で公開されます。
この URL を共有すれば、開いた人同士が「マッチング」で繋がれます。

> ヒント：接続先を一時的に切り替えたいときは URL に `?server=wss://...` を付けても上書きできます。

---

## 構成

```
1on1chat/
├─ package.json / deno.json
├─ docs/                    # フロントエンド（GitHub Pages 配信）
│  ├─ index.html            #   画面 & スタイル（くすみカラー・もこもこ雲）
│  ├─ config.js             #   ★ バックエンド URL 設定
│  ├─ core.js               #   純粋ロジック（DOM/ネットワーク非依存）
│  ├─ ui.js                 #   DOM描画（雲・ログ・SVGアバター）
│  └─ app.js                #   WebSocket接続・雲アニメ・配線
├─ server/
│  ├─ matchmaker.js         # マッチングロジック（純粋クラス／Node・Deno共用）
│  ├─ relay.js              # メッセージ整形＋ディスパッチャ（Node・Deno共用）
│  ├─ server.js             # Node: HTTP静的配信 + WebSocket（ローカル/テスト用）
│  ├─ start.js              # Node 起動エントリ
│  └─ deno_server.ts        # Deno Deploy エントリ（WebSocket + 静的配信）
└─ test/                    # 上記テスト一式
```

## アーキテクチャの要点

- **ロジックはフロント/バックで分離**：`matchmaker.js`（マッチング）と `relay.js`（整形・中継）は
  Node サーバーと Deno サーバーの**両方が同じファイルを import**。フロントも `core.js`（状態機械・物理・検証）を
  DOM・ネットワークから切り離しているため、ブラウザ無しで単体テストできます。
- **中継はサーバー集約**：チャット/プロフィールは相手のみに転送し、送信者にはエコーしません。
  画像はサイズ上限を超えると破棄、テキスト/名前は長さをクランプします。
- **再接続**：サーバーとの接続が切れると自動で再接続を試みます。

## 制約・メモ

- GitHub Pages は https のため、`config.js` の接続先は必ず `wss://`（TLS）にしてください（Deno Deploy は自動対応）。
- マッチングは同じバックエンドに接続しているユーザー同士で成立します。
- 雲の上昇アニメは標準の `requestAnimationFrame` を使用（バックグラウンドタブでは省電力のため一時停止します）。
