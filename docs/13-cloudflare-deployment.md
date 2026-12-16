# Cloudflare Workers Static Assets への配信

- 日付: 2026-12-16
- 公開先: `https://easyw2in.kakuritux99a.f5.si/`
- 配信基盤: Cloudflare Workers Static Assets（無料枠）
- Worker 名: `easyw2in`
- リポジトリ: `KAKURITU-P/EasyW2IN`
- 開発ブランチ: `main` / 正式公開ブランチ: `production`

この文書は公開基盤の準備までを扱う。実際の DNS 登録・デプロイ・正式公開は代表者の承認後に行う。

## 1. 配信用ディレクトリ

`npm run build`（Cloudflare 上）または `deno task build:dist`（ローカル）で `dist/` を生成する。許可リスト方式で、リポジトリ全体はコピーしない。

```
dist/
  index.html
  src/                アプリ本体（app.js, core/, ui/, runtime/, lib/）
  styles/app.css
  vendor/             noble-ed25519.js と第三者ライセンス
  LICENSE
  NOTICE
  _headers            Cloudflare 用のセキュリティヘッダー
```

含めないもの: `.git`、`tests/`、`tools/`、`docs/`、`verification/`、`scripts/`、`package.json`、`wrangler.jsonc`、署名鍵、認証情報、個人データ。

生成元: `scripts/build-dist.mjs`。検証: `scripts/validate-dist.mjs`。

## 2. Cloudflare 設定

`wrangler.jsonc`:

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "easyw2in",
  "compatibility_date": "2026-12-16",
  "assets": { "directory": "./dist" },
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "easyw2in.kakuritux99a.f5.si", "custom_domain": true }],
  "observability": { "enabled": false }
}
```

- Worker のサーバー側コードは無い（静的アセットのみ）。
- D1、KV、R2、Durable Objects、サーバー API、アカウント、Analytics、外部トラッキングは導入しない。
- `workers_dev` と `preview_urls` を無効にし、正式ドメインだけを使う。
- `observability` は無効（署名鍵を扱うアプリに不要なログ収集を足さない）。

管理画面に入力する値:

| 項目 | 値 |
| --- | --- |
| Worker 名 | `easyw2in` |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Root directory | リポジトリルート |
| Production branch | `production` |
| Custom domain | `easyw2in.kakuritux99a.f5.si` |
| Node | 22.19 以上（Wrangler 4.173.1 の要件） |

## 3. セキュリティヘッダー

`_headers`（元ファイル `scripts/_headers`）で全パスに適用する。Workers Static Assets は `_headers` を解釈し、ファイル自体は配信しない。

| ヘッダー | 値 / 理由 |
| --- | --- |
| Content-Security-Policy | `default-src 'self'`。外部 script を禁止し、`script-src 'self'`。スタイルはインライン style 属性と Shadow DOM への注入が必要なので `'unsafe-inline'`。`img-src 'self' data: blob:` はアイコン・画像プレビューとダウンロード用。`connect-src 'self'` で外部通信を禁止。`frame-src 'self'` は Preview ホスト iframe のみ。`frame-ancestors 'none'` で埋め込みを禁止。`object-src 'none'`、`base-uri 'none'`、`form-action 'none'`、`worker-src 'none'` |
| X-Content-Type-Options | `nosniff`。MIME の推測を禁止 |
| X-Frame-Options | `DENY`（`frame-ancestors` の補助） |
| Referrer-Policy | `no-referrer`。URL や利用状況を外部へ渡さない |
| Permissions-Policy | カメラ、マイク、位置情報、支払い、USB などを無効化 |
| Cross-Origin-Opener-Policy | `same-origin` |
| Cross-Origin-Resource-Policy | `same-origin` |
| Cache-Control | `no-cache`。ファイル名にハッシュが無いため、長いキャッシュは更新を取り逃す。将来、ハッシュ付き資産にだけ長いキャッシュを付ける |

- `index.html` の meta CSP は `_headers` の CSP から `frame-ancestors` を除いたものと一致させ、`validate-dist.mjs` で差分を検査する。
- Preview の内側の文書は独自の CSP（`default-src 'none'`）を持ち、親の CSP を弱めない。`sandbox="allow-scripts"`（`allow-same-origin` なし）で親の DOM・IndexedDB・鍵へアクセスできない。
- Cloudflare の自動 script 挿入（Web Analytics の自動注入など）は有効にしない。Rocket Loader などの最適化も、署名鍵を扱うページでは使わない。ダッシュボード側で有効化しない運用とする。

## 4. ビルドとデプロイ

`package.json`:

```json
"scripts": {
  "build": "node scripts/build-dist.mjs",
  "validate": "node scripts/validate-dist.mjs",
  "preview": "npm run build && wrangler dev",
  "dry-run": "npm run build && npm run validate && wrangler deploy --dry-run",
  "deploy": "npm run build && npm run validate && wrangler deploy"
}
```

- `wrangler` は `4.173.1` に固定。
- npm は配信ツール（Wrangler）の管理だけに使い、アプリ本体は npm に依存しない。
- `deploy` はビルドと検証が失敗した場合に Wrangler を実行しない（`&&`）。
- Cloudflare の Build command は `npm run build`、Deploy command は `npm run deploy`。
- 既存の Deno テストはそのまま `deno task test`。

実行順序:

1. `npm ci`（ロックファイルがある場合）または `npm install`
2. `npm run build`
3. `npm run validate`
4. `npm run deploy`（内部で 2〜3 を再実行し、`wrangler deploy`）

**ロックファイル**: この作業環境には Node.js / npm が無いため、`package-lock.json` を生成できなかった。Node 環境で一度 `npm install` を実行し、生成された `package-lock.json` をコミットする必要がある。それまでは `npm install` が毎回依存を解決するため、再現性は完全ではない。

## 5. ローカル検証の結果

- `deno task build:dist`: 成功。`dist/` に許可リストのファイルだけを生成。
- `deno task validate:dist`: 成功。許可リスト、必須ファイル、絶対ローカルパス・秘密鍵マーカーなし、CSP の一致、index.html の参照先、LICENSE / NOTICE を確認。
- `dist/` をローカル HTTP サーバーで配信して確認:
  - Projects、Designer、Chains、コンポーネントガイド、Preview、Export が動作。
  - `verification/runtime-check/vn-pad.ew2in` を UI から読み込み、Designer と Preview で動作（`key.tap("ENTER")`）。Export でパッケージ生成。
  - このオリジンで検証用の新しい鍵を生成し、署名付き `.w2in` を生成。`signature.verify` が成功。
  - 暗号化バックアップをダウンロード。JSON は `easyw2in-key-backup`、PBKDF2-SHA256 + AES-256-GCM で、seed の平文を含まない。
  - バックアップからの**復元 UI は未完了**。復元ボタンがネイティブのファイル選択を開き、この自動化環境からは非表示のファイル入力を操作できなかった。
  - console の CSP 違反・エラーなし。このタブの 34 リクエストに外部オリジンへの通信は無かった。
- `deno task test`: 77 passed / 0 failed（本変更前の最終実行）。本変更後にも再実行する。
- Wrangler の dry-run は **未実施**。この環境に Node.js / npm / Wrangler が無いため。`npm run dry-run` を Node 環境で実行する必要がある。

## 6. 署名鍵と保存データ

現状（変更なし）:

- 秘密鍵の seed はブラウザの IndexedDB（`easyw2in` の `keys`）に保存される。OS のキーストアではない。
- バックアップはパスワードで暗号化される。復元にはバックアップ JSON とパスワードが必要。
- プロジェクトや `.w2in` に鍵は含まれない。アプリは鍵やプロジェクトを外部へ送信しない。

新しいオリジンの効果:

- `https://easyw2in.kakuritux99a.f5.si/` は専用オリジンであり、GitHub Pages の `https://<owner>.github.io` 配下の他プロジェクトと IndexedDB を共有しない。前回の同一オリジン問題は構造的に解消する。
- 残る脅威: EasyW2IN 自身の XSS、配信コードの改ざん（Cloudflare アカウント・GitHub・依存の侵害）、ブラウザ拡張、端末のマルウェア、共用端末。

データ移行（手動のみ）:

1. 旧オリジンで各プロジェクトを `.ew2in` に書き出す。
2. 旧オリジンで署名鍵の暗号化バックアップを書き出す。
3. 新オリジンで `.ew2in` を読み込み、バックアップから鍵を復元する。
4. 旧オリジンのデータは自動では消えない。IndexedDB はオリジンごとに独立しており、移行はコピーである。

最終提案:

- 当面: 専用オリジン + IndexedDB 保存 + 暗号化バックアップ + 別媒体への保管。
- 次段階の候補: 保存時にパスフレーズで暗号化する（署名時に解除する）。ただし解除後はメモリ上に存在し、同一オリジンで動く悪意ある script への対策にはならない。
- 非抽出の `CryptoKey` は WebCrypto の Ed25519 対応と同梱の noble 実装の関係で現実的ではない。
- 今回、保存方式は変更しない。既存の鍵も破棄・再生成しない。

## 7. 公開承認後の production 反映

1. `main` の検証済みコミットを確認（テスト・ビルド・検証が成功）。
2. 代表者の承認後に `production` をそのコミットへ進める（通常のマージまたは fast-forward）。
3. Cloudflare Workers Builds が `production` をビルドし、`npm run deploy` を実行。
4. カスタムドメインの割り当てと DNS の確認（代表者）。
5. `https://easyw2in.kakuritux99a.f5.si/` でスモークテスト。
6. 公開タグ・Release は別途の承認で作成。

## 8. ロールバック

- Cloudflare の Worker のバージョン履歴から直前の正常なバージョンへ戻す（`wrangler rollback` またはダッシュボード）。
- または `production` を直前の正常コミットへ戻し、再デプロイする。
- データはサーバーに無い（静的アセットのみ）。利用者のブラウザ内のプロジェクト・鍵はデプロイでは変わらない。
- 履歴の書き換えや force-push は行わない。

## 9. 残存課題

- `package-lock.json` の生成とコミット（Node 環境が必要）。
- Wrangler の dry-run（Node 環境が必要）。
- バックアップからの復元 UI の実操作確認。
- 実 W2IN Box での検証（別途、代表者の許可が必要）。
- モバイル、IME、画面読み上げの確認。
- 署名鍵の保存方式（パスフレーズ暗号化など）の最終決定。
