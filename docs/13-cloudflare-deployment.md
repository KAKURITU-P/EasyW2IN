# Cloudflare Workers Static Assets への配信

- 日付: 2026-12-16
- 公開先: `https://easyw2in.kakuritux99a.f5.si/`
- 配信基盤: Cloudflare Workers Static Assets（無料枠）
- Worker 名: `easyw2in`
- リポジトリ: `KAKURITU-P/EasyW2IN`
- 開発ブランチ: `main` / 正式公開ブランチ: `production`

## 0. 公開先の移行（2026-12-18）

- 正式公開 URL: <https://easy.w2in.workers.dev/>（Worker 名 `easy`、`wrangler.easy.jsonc`、`workers_dev` 有効）
- 旧公開 URL: <https://easyw2in.kakuritux99a.f5.si/>（Worker `easyw2in`、`wrangler.jsonc`）。当面維持し、削除や強制転送は代表者の承認まで行わない。
- デプロイ設定は分離する。旧: `npm run deploy` / 新: `npm run deploy:easy`（dry-run も同様）。
- 公開管理: 旧 Worker は `production`、新 Worker は `production-easy`。旧 `production` は変更しない。Cloudflare Workers Builds の新 Worker 側では、Production branch を `production-easy`、Deploy command を `npm run deploy:easy`（`--config wrangler.easy.jsonc` を明示）にする。
- 2026-12-18: Deno 経由の Wrangler 4.173.1 で Worker `easy` を初回デプロイした。公開 URL は <https://easy.w2in.workers.dev/>（Version ID `d7ab3c09-c758-4e40-ad6a-8e66b01fdd6f`）。旧 URL <https://easyw2in.kakuritux99a.f5.si/> も引き続き動作する。
- プロジェクトと署名鍵の移行は手動。手順は [公開先の移行](14-origin-migration.md)（日英）。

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
- `/src/ui/preview-host.html`（および拡張子省略時の `/src/ui/preview-host`）だけは、`_headers` の後続ブロックで `! Content-Security-Policy` と `! X-Frame-Options` により全体設定を解除し、Preview 専用の CSP を設定する。理由: この文書は iframe に埋め込まれ、インライン script を実行するため、`frame-ancestors 'none'` / `X-Frame-Options: DENY` / `script-src 'self'` のままでは動かない。専用 CSP は `frame-ancestors 'self'`、`script-src 'unsafe-inline'`、`connect-src 'none'` とし、`allow-same-origin` は追加しない。親の sandbox（`allow-scripts` のみ）による隔離は変わらない。
- ヘッダーの解除・再設定は Cloudflare の仕様（同一パスに一致する全ルールを適用し、`! Header-Name` で解除、同名は上書き）に従う。`validate-dist.mjs` は `_headers` を同じ規則で解決し、Preview 用パスで全体 CSP が残っていないこと、`X-Frame-Options` が消えていること、Preview の meta CSP と一致することを検査する。
- `wrangler.jsonc` の `assets.html_handling` は既定のままにし、`/src/ui/preview-host` にも同じヘッダーを用意して、拡張子省略やリダイレクト時にも適用されるようにする。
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

1. `npm ci`
2. `npm run build`
3. `npm run validate`
4. `npm run deploy`（内部で 2〜3 を再実行し、`wrangler deploy`）

Node.js が無い環境では Deno 経由で実行できる。`node_modules/` と `deno.lock` はコミットしない。

```powershell
deno install npm:wrangler@4.173.1
deno run -A npm:wrangler@4.173.1 login --device
deno run -A npm:wrangler@4.173.1 deploy --dry-run --config wrangler.easy.jsonc
deno run -A npm:wrangler@4.173.1 deploy --config wrangler.easy.jsonc
```

注意: `deno install` が `package.json` の `devDependencies` を `dependencies` に書き換える場合がある。実行後に `git diff package.json` を確認し、意図しない変更を戻す。

**ロックファイル**: `package-lock.json`（lockfileVersion 3、137 パッケージ）をコミット済み。`wrangler` は `4.173.1`、すべて `registry.npmjs.org` から取得し、integrity を持つ。以後は `npm ci` を使う。Actions 上で `npm ci` → `npm run build` → `npm run validate` → `npm run dry-run` が実行される。

## 5. ローカル検証の結果

### 5.1 検証の区別

- **meta CSP のみ**: 通常の静的サーバーで `dist/` を配信した場合。`index.html` の meta CSP は効くが、`_headers` の HTTP ヘッダー（`frame-ancestors`、`X-Frame-Options`、Permissions-Policy など）は適用されない。
- **HTTP ヘッダー適用**: `_headers` を Cloudflare と同じ規則（一致する全ブロックを適用、`!` で解除、同名は上書き）で解決してレスポンスに付けるローカルサーバーで `dist/` を配信した場合。今回の最終確認はこちらで行った。

### 5.2 結果

- `deno task build:dist`: 成功。`dist/` に許可リストのファイルだけを生成。
- `deno task validate:dist`: 成功。許可リスト、必須ファイル、絶対ローカルパス・秘密鍵マーカーなし、全体 CSP と Preview 用 CSP の解決結果、index.html と preview-host.html の meta CSP の一致、LICENSE / NOTICE を確認。
- HTTP ヘッダー適用サーバー（Chromium）:
  - EasyW2IN 本体が起動。Projects、Designer、Chains、ガイド、Preview、Export が動作。
  - `verification/runtime-check/vn-pad.ew2in` を UI から読み込み、Preview で「次へ」→ `key.tap("ENTER") → ok`、SDK ログ表示。
  - Preview の内側フレームから `window.parent.document`、`indexedDB.open`、`localStorage` を試すとすべて `SecurityError`。
  - 外部オリジンへの通信なし。console の CSP 違反・エラーなし。Preview は 3 フレーム構成（本体 / preview-host / 生成 Input）。
  - このオリジンで検証用の鍵を生成し、署名付き `.w2in` を生成。`signature.verify` 成功。
  - 暗号化バックアップをダウンロードし、同じバックアップから復元。UI に「署名鍵を復元しました。」と表示され、指紋が一致。バックアップは PBKDF2-SHA256 + AES-256-GCM で seed の平文を含まない。
  - LICENSE・NOTICE は `dist/` に含まれ、HTTP で取得できる。
- `deno task test`: **77 passed / 0 failed**、`deno lint`: clean。
- **Wrangler の dry-run は未実施**。この環境に Node.js / npm / Wrangler が無いため。`deploy-check.yml` の Actions 実行、または Node 環境での `npm run dry-run` が必要。

### 5.3 復元 UI の注意

復元ボタンはネイティブのファイル選択を開く。自動化環境では非表示のファイル入力を直接操作できないため、検証時は入力要素を DOM に再接続してからバックアップ JSON を渡した。アプリの復元処理自体は動作したが、通常のクリックからファイル選択までの操作は人手での確認が必要。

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

### 7.1 初回接続の安全手順

Cloudflare の Git 連携は、初期状態では GitHub の既定ブランチ（`main`）を本番として扱う可能性がある。`wrangler.jsonc` には正式ドメインの route があるため、`main` から `wrangler deploy` が走ると意図せず公開され得る。次の順序を守る。

1. `production` ブランチを、代表者が承認した `main` のコミットから作成する（承認前は作成しない）。
2. Cloudflare の Workers Builds でリポジトリを接続する際、**Production branch を `production` に設定する**。
3. UI が初回ビルドを強制する場合は、**Deploy command を `npm run build` など非デプロイのコマンドにする**か、ビルドをキャンセルする。`wrangler deploy` を `main` で実行しない。
4. カスタムドメイン（`easyw2in.kakuritux99a.f5.si`）は、`production` の設定と代表者の公開承認が完了するまで追加しない。`workers_dev` と `preview_urls` は無効なので、route が無ければ公開 URL は無い。
5. 承認後、Deploy command を `npm run deploy` に戻し、`production` から初回デプロイする。
6. デプロイ結果を確認してからカスタムドメインを割り当てる。

ダッシュボードが `workers.dev` の URL を自動で有効にした場合は、公開前に無効化する。

### 7.2 通常の反映手順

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

- Wrangler の dry-run: Actions の deploy-check で成功したことを代表者が確認済み（このローカル環境では Node.js / npm が無いため未実行）。
- Cloudflare 実環境（`wrangler dev` またはデプロイ後）での `_headers` 適用確認。特に Preview 用パスの解除と、拡張子省略時の挙動。
- 復元の通常クリック操作（ネイティブのファイル選択）の人手確認。
- 実 W2IN Box での検証（別途、代表者の許可が必要）。
- モバイル、IME、画面読み上げの確認。
- 署名鍵の保存方式（パスフレーズ暗号化など）の最終決定。
