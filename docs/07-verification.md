# 検証記録

- 日付: 2026-12-15
- 環境: Windows / Deno（ローカル開発環境）/ Chromium ブラウザ
- 対象: EasyW2IN 初期試作（formatVersion 1）

## 1. 自動テスト

実行:

```powershell
deno task test
```

結果: **66 tests passed / 0 failed**（`tests/`、約 4 秒）。

| ファイル | 件数 | 内容 |
| --- | --- | --- |
| `tests/ed25519.test.js` | 2 | RFC 8032 テストベクター 1、改変署名の拒否 |
| `tests/zip.test.js` | 8 | ZIP 往復、決定性、重複拒否、DEFLATE 読み込み、展開中サイズ上限、パス・アーカイブサイズ・ヘッダー整合性 |
| `tests/w2in.test.js` | 7 | 未署名/署名パッケージ、鍵不一致の拒否、改変検出、危険パス拒否、ID/entry 検証 |
| `tests/project.test.js` | 7 | プロジェクト ZIP 往復、資産欠落の fail-closed、壊れた接続、ID 再割当、厳密検証、形式 1→2 移行 |
| `tests/codegen.test.js` | 6 | エスケープ、Preview 専用フックの非混入、CSP、ダブルタップ遅延の条件、画像資産の同梱、ES2017 以降の API 不使用 |
| `tests/chain-layout.test.js` | 3 | 階層レイアウトの非重複、循環ノードの配置、空き位置の探索 |
| `tests/component-bindings.test.js` | 1 | ダブルタップ遅延の判定 |
| `tests/component-events.test.js` | 1 | コンポーネント・イベント対応表と実行時 bindings の一致 |
| `tests/chain-runtime.test.js` | 25 | 入力所有（session/source/run）、press/release の別 Run、複数所有者、`key.up` の範囲、tap 競合、キャンセル、権限剥奪、ポインタ、イベント値のテキスト送信、方向フィルタ、所有者 ID の完全一致、操作終了後の遅延保持の拒否、全解放後の遅延保持の拒否、緊急解放、タイマー独立、非表示・再開、分岐、繰り返し、共通チェーン、ステップ上限 |
| `tests/verification-artifacts.test.js` | 6 | 実 Runtime 検証用の 3 プロジェクトの読み込み・厳密検証、3 パッケージの整合性・ID・権限 |

補足: ステップ上限テストは意図的に無限ループを作り、100,000 ステップで Run が停止することを確認する（約 3 秒）。

## 2. W2IN 参照実装との相互運用

参照規格: W2IN 1.0（`spec-v1.0` / `e1abd50`、2026-12-15 制定）。

EasyW2IN が生成した `.w2in` を、W2In-Pads の参照ツール
`tools/inspect_w2in.py`（W2IN Runtime Core を import しない独立実装）で検査した。
ツールは変更していない。

### 2.1 開発用 fixture（署名）

```powershell
deno task fixture
python "$W2IN_PADS/tools/inspect_w2in.py" dist\easyw2in-demo-signed.w2in
```

結果:

```
id:          dev.easyw2in.demo
name:        EasyW2IN Demo Input
version:     0.1.0
spec:        0.1
protocol:    1..1
entry:       content/index.html
signature:   present=True verified=True keyId=easyw2in.test-only
integrity:   OK
```

固定のテスト専用 seed（32 バイトの 42）を使用。実在の識別子ではない。

### 2.2 ブラウザ UI から生成したパッケージ（署名 + アイコン）

Chromium で EasyW2IN を操作し、Export 画面から
Ed25519 鍵を生成、1×1 PNG のアイコンをアップロード、`.w2in` を生成・
ダウンロードした。そのファイルを参照ツールで検査した。

```
id:          dev.example.myinput
name:        Demo Input
version:     0.1.0
spec:        0.1
protocol:    1..1
entry:       content/index.html
icon:        assets/asset_mxompuwb_d64009c4526a-icon.png
signature:   present=True verified=True keyId=easyw2in-dev.example.myinput
key sha256:  bf927a5bbb5c1becd495cbb26a11c852fc8f2937f7f0301b79e392cdaedaaec0
integrity:   OK
files:
      68  assets/asset_mxompuwb_d64009c4526a-icon.png
    2250  content/app.js
   18976  content/chain-runtime.js
   11878  content/component-bindings.js
    1216  content/index.html
    4539  content/style.css
```

EasyW2IN の自己検査でも `zip.read`, `manifest.*`, `integrity.verify`,
`signature.verify`, `icon.dimensions`, `package.size` がすべて pass した。

### 2.3 プロジェクトファイル

ブラウザの Projects 画面から `Demo Input.ew2in` を書き出し、Deno で
`importProjectFile()` に読み込んだ。

```
{"name":"Demo Input","children":1,"chains":2,"assets":["asset_mxompuwb_d64009c4526a"],"warnings":[]}
```

### 2.4 公式 manifest Schema

W2IN 1.0 の公式 Schema（`schemas/manifest.schema.json`）に対し、生成した
manifest を `jsonschema` で検証した。

```powershell
deno task fixture
python tools\validate_manifest_schema.py dist\easyw2in-demo-signed.w2in --schema "$W2IN/schemas/manifest.schema.json"
```

結果: `manifest: VALID against manifest.schema.json`。

## 3. ブラウザ操作の確認（7 手順）

| # | 手順 | 結果 |
| --- | --- | --- |
| 1 | プロジェクトを作成（Demo Input） | 成功。Designer へ遷移 |
| 2 | Designer でボタンを配置 | 成功。ツリーとキャンバスに反映 |
| 3 | Chains でイベント→キー入力を設定 | 成功。SVG ポート間の実ドラッグで接続 |
| 4 | Preview で入力イベントを確認 | 成功。ボタン押下→tap→`key.tap("A") → ok` |
| 5 | プロジェクトを保存・再読み込み | 成功。ページ再読込後もノード・接続・署名鍵指紋が保持された |
| 6 | `.w2in` を生成 | 成功。署名付き、アイコン付き |
| 7 | W2IN 検証ツールで検査 | 成功。上記 2.2 |

### 3.1 Preview の追加確認

- 権限 `input.keyboard` を親画面で解除してボタンを押すと、
  `key.tap("A") → ERROR PERMISSION_DENIED` が記録され、Run は終了し、
  アプリやセッションは停止しなかった。
- イベントログ、押下中キー、変数の表示を確認した。
- エディター本体は CSP（`script-src 'self'` など）を宣言している。Preview の生成コードは
  `src/ui/preview-host.html` の sandbox iframe 内で実行し、エディターの CSP を弱めない。
  Chromium で console error が無いこと、入れ子の Preview でボタン押下 →
  `key.tap("A") → ok` が実行されることを確認した。
- iframe は `sandbox="allow-scripts"`（`allow-same-origin` なし）で、
  Preview 文書側の CSP は `default-src 'none'`、`connect-src 'none'` を指定している。
  ブラウザ上で親ストレージやネットワークへの到達は確認していない（設計上の隔離）。

## 4. 未検証

- 実 W2IN Box / W2IN Runtime / RDP セッションでの実行。2026-12-15 時点で
  `adb devices` に接続端末が無く、ローカルに W2IN Box の APK は存在するが実行していない。
- 実機 Android WebView、スマートフォン・タブレットでの編集。
- 暗号化鍵バックアップの書き出し・復元のブラウザ UI 操作（暗号処理は設計済み、自動テストは未追加）。
- 指紋に対応する鍵が消えた場合の復元 UI。
- プロジェクトファイルのブラウザ UI からの読み込みと ID 衝突時の置換/複製操作（コアの往復・再割当は 2.3 と自動テストで確認）。
- Free コンテナ内のドラッグ配置、スナップ・整列。
- アクセシビリティ監査。
- Firefox / Safari。
- 大規模プロジェクトの性能。
- ジョイスティックの再設計、プログレスバー/ラベルの動的更新（設計提案は `docs/10-component-design-review.md`）。

## 5. 結論

初期試作は、7 手順の一連の流れと、生成パッケージの参照実装による署名・整合性
検証を満たした。実 Runtime および実機の確認は未実施であり、W2IN 適合性の
保証ではない。

## 6. 設計レビューへの対応（2026-12-15）

- **入力所有**: `session` / `source` / `run` の 3 種類の所有者を導入。press チェーンの終了で
  セッション所有のキーを解放せず、別 Run の release チェーンが解放できる。複数所有者、
  tap 競合、キャンセル、権限剥奪、ポインタボタンをテストした。
- **タイマー**: timer イベントノードごとに独立した周期を実行。非表示時は停止して入力を解放し、
  表示時に再開する。
- **プロジェクト**: インポート時に ID を再割当し、明示承認なしに既存プロジェクトを置換しない。
  保存・削除は IndexedDB の単一トランザクション。型・範囲・ノード・パラメーター・資産参照の
  厳密検証を追加した。
- **ZIP**: 展開中の実サイズ上限、アーカイブサイズ、パス、ヘッダー整合性、重複、末尾データを検査する。
- **署名鍵**: GitHub Pages の共有オリジンの脅威を `docs/05-security-design.md` に追加。
  CSP を設定し、Preview を別ドキュメントに分離。既存鍵の破棄・再生成は行っていない。
- **コンポーネント**: イベント対応表と実行時 bindings の一致テスト、ダブルタップ遅延の条件化、
  十字キーの pointer ID 管理、テキスト入力値の `text.send` 経路、画像資産の Preview/Export 一致を
  修正。ジョイスティック、プログレスバー、動的ラベルは設計提案として整理した。
- **W2IN 1.0**: `spec-v1.0` / `e1abd50` を現行参照に更新。パッケージ形式 0.1、プロトコル 1、
  WOSP は Draft。制定は完全適合や安全性の保証ではない。

## 7. 制作体験の再評価（2026-12-16）

### 7.1 方法

- 基準: `bc7b71d` 時点で制作した VN Pad、Shortcut Pad、Touchpad（ブラウザ内に保持）。
- 改善後: 同じ構成を通常の制作 UI から「VN Pad (改善後)」「Shortcut Pad (改善後)」「Touchpad (改善後)」として作り直した。
- チェーンの編集はパレット、Inspector、ポート操作で行い、内部 JSON やストアを直接編集していない。
- 部品のジェスチャーは、sandbox 化した Preview（模擬 SDK）内の DOM PointerEvent で駆動した。ツールバー、パネル開閉、Designer/Chains の相互移動、ポートのクリック接続は実際のブラウザクリックでも確認した。
- ノード数・接続数は Chains のツールバー表示から記録した。

### 7.2 比較

| Input | 基準ノード/接続 | 改善後ノード/接続 | 手動のポート接続 |
| --- | --- | --- | --- |
| VN Pad | 26 / 16（テキスト入力の追加後） | 26 / 13 | 16 → 0 |
| Shortcut Pad | 15 / 9 | 15 / 9 | 9 → 0 |
| Touchpad | 16 / 8 | 16 / 8 | 8 → 0 |

- 手動のポート接続は合計 33 回から 0 になった（アクション追加時の自動接続）。
- ノード配置の手動ドラッグは、基準では重なりを避けるために必要だった。改善後は空き位置への自動配置だけで作成できた。
- 十字キーの方向割り当て: 基準は 1 チェーン、8 ノード、7 接続、`if` 3 個。改善後は 4 チェーン、8 ノード、4 接続、`if` 0 個。ノード数は同じだが、各チェーンが「イベント（方向）」＋「キー押下」の 2 ノードになった。
- ノード数自体は 3 作品とも増減していない。削減できたのは接続操作、レイアウト操作、条件分岐の概念的な負担。

### 7.3 動作の確認（模擬 SDK）

- 方向フィルタ: 十字キーの上を押すと「上」のチェーンだけが開始し、`key.down("UP")`、解放で `key.up("UP")`。
- `key.up` の範囲: Ctrl ボタン保持中にマクロ（Ctrl down/A/C/Ctrl up）を実行しても Ctrl は保持され、ボタン解放時にだけ `key.up("CTRL")`。
- テキスト入力: 入力中は `change` のみ（購読チェーンなし）。Enter で `submit` → `text("abc")` が 1 回。
- タッチパッド: 移動で `dragStart` → 左ボタン down、`drag` → `pointer.move`、解放で左ボタン up。タップは左ボタン解放後に `pointer.click(left)`。長押しは左ボタンを伴わず `pointer.click(right)`。キャンセルは `pointer.button(left, false)` のみで `releaseAll` を呼ばない。

### 7.4 残る問題

- 方向ごとにイベントノードが必要で、ノード数は減らない。イベント種別の選択肢（ドラッグ / ドラッグ開始 / ドラッグ終了）は名前が似ている。
- スイッチは状態を永続化せず、Chains から表示状態を変更できない。
- 自動配置は矩形の重なりを避けるが、グラフの意味的なまとまりまでは考慮しない。
- 実 W2IN Box での確認は未実施。模擬 SDK の結果を実 Runtime の合否として扱わない。

### 7.5 未検証

- 実 W2IN Box / W2IN Runtime / 実機。
- 実 IME での変換中・確定の挙動。
- モバイル、Firefox / Safari、画面読み上げによるアクセシビリティ監査。
- 暗号化鍵バックアップの UI、プロジェクト読み込みの衝突操作。

## 8. 公開前の品質改善（2026-12-16）

### 8.1 所有者 ID の完全一致

- `releaseOwnerPrefix()` は `owner === prefix || owner.startsWith(prefix + ":")` で判定する。`run:run_1` が `run:run_10` を解放しない。
- `source:<id>`（方向なし）は `source:<id>:<direction>` をまとめて解放する。`source:<id>` と `source:<id>0` のような別 ID は一致しない。

### 8.2 操作終了後の遅延入力

- 入力元の操作終了時刻を記録し、操作終了後に `source` 保持を取得しようとする Run は拒否する。理由をログに残す。
- 意図的な遅延マクロ（`run` / `session` 保持）は止めない。
- 全入力解放（緊急解放、権限剥奪、外部解放）の後は、既存の Run と、次の操作が始まるまでの入力発生をブロックする。新しい操作で再開する。
- 通常の操作終了、操作キャンセル、セッション全体の安全停止を区別する。

### 8.3 修正前後の回帰

`72b0728` のスナップショットに新しいテストを適用すると **6 件が失敗**し、修正後は同じテストが通る。

- run_1 と run_10 の所有者識別
- source の所有者識別（btn1 / btn10）
- 操作終了後の source キー保持の拒否
- 全解放後の source キー保持の拒否
- 操作終了後のポインタボタン保持の拒否
- 緊急解放後の待機 Run の入力拒否

意図的な遅延マクロのテストは修正前後とも通る（過剰な停止をしていないことの確認）。

### 8.4 実 Runtime 検証用の成果物

`verification/runtime-check/` に、通常の制作 UI から作った 3 Input の `.ew2in` と、通常の Export から生成した `.w2in`、SHA-256、権限、期待結果、実機手順を置いた。

- 3 パッケージとも公式 manifest Schema（W2IN 1.0）に **VALID**。
- 3 パッケージとも整合性検査に合格し、**未署名**。署名鍵は選択・変更していない。
- 実 W2IN Runtime / 実機では **未検証**。

### 8.5 未検証

- 実 W2IN Box での 3 成果物の実行。
- 実機 IME、モバイル、画面読み上げ。
- 暗号化鍵バックアップの UI 操作。
- 専用オリジンや暗号化保存の採用（設計案は `docs/12-key-storage-and-origin.md`）。

## 9. コンポーネントガイドとイベント値の理解支援（2026-12-16）

- ガイド: 初期パレットの 11 種と、互換のため残るジョイスティック・プログレスバー・画像。初回追加時に表示し、Inspector の「?」で再表示する。自動表示はブラウザ内の設定（localStorage）で無効化でき、プロジェクトや `.w2in` には含めない。
- イベント値: `src/core/component-events.js` を単一の情報源とし、Chains の選択肢に「意味（field・型）」と説明を表示する。型は部品とイベントの組み合わせで解決する（`value` はスライダーで数値、スイッチで真偽値、テキスト入力で文字列）。方向は十字キー・ジョイスティック・タッチパッドだけが提供する。
- 検証: 数値を要求するフィールドへの文字列イベント値、上流イベントが提供しない値、一部経路での欠落、経路による型の混在を警告する。構造エラーとは区別し、既存プロジェクトの設定を書き換えない。Export は警告では止まらない。
- アクションノードの説明: `NODE_HELP` を Inspector に表示する。ポインタ移動の相対量、ホイールのスクロール量、キー保持と解放範囲を含む。
- Japanese UI の CSS 用語: `stretch` / `flex-start` などは内部値を維持し、表示だけ「伸ばす」「先頭」「中央」「末尾」「両端を空ける」「均等に空ける」にした。
- 回帰: **76 tests passed / 0 failed**（`tests/`）。既存の VN Pad、Shortcut Pad、Touchpad、形式 1→2、Export、署名のテストを含む。
- ブラウザ確認: 新規プロジェクトでスライダー追加 → ガイド表示 → 「?」で再表示 → 自動表示オフで再追加時に非表示 → 再び有効化。Chains でスライダー → 値の変更 → ホイール（Y: イベント値 value）を作成し、`sourceId` を選ぶと型の警告、`value` なら警告なし。Preview でスライダー操作により `wheel(0, 100)` が発生。
- スクリーンショット: スライダーのガイド（改善後）を取得。イベント値 UI の改善前は内部識別子だけが並ぶ状態で、改善後は上記のラベル付き表示。画像の追加取得はしていない。

## 10. Cloudflare 配信基盤の準備（2026-12-16）

- 公開先は Cloudflare Workers Static Assets の専用オリジン `https://easyw2in.kakuritux99a.f5.si/`（代表者決定）。GitHub Pages は使わない。
- `dist/` を許可リスト方式で生成する `scripts/build-dist.mjs` と、配布前検査の `scripts/validate-dist.mjs` を追加した。
- `wrangler.jsonc`（静的アセットのみ、KV / D1 / R2 / Durable Objects なし）と `package.json`（Wrangler `4.173.1` 固定、`build` / `validate` / `dry-run` / `deploy`）を追加した。
- `_headers` に CSP、`nosniff`、`no-referrer`、Permissions-Policy、`frame-ancestors 'none'`、`no-cache` を設定した。`index.html` の meta CSP と `_headers` の一致を検査する。
- Preview ホスト（`/src/ui/preview-host.html` と拡張子省略時）だけは、`! Content-Security-Policy` と `! X-Frame-Options` で全体設定を解除し、`frame-ancestors 'self'`・`script-src 'unsafe-inline'` の専用 CSP にする。`allow-same-origin` は追加しない。
- HTTP ヘッダーを適用したローカル配信で、Preview の動作、SDK ログ、親 DOM / IndexedDB / localStorage へのアクセスが `SecurityError` になること、外部通信が無いことを確認した。
- `.github/workflows/deploy-check.yml` を追加。Node 22 で依存解決、`npm run build`、`npm run validate`、`npm run dry-run` を実行し、ロックファイルが無い場合は artifact として保存する。
- `dist/` のローカル配信で Projects、Designer、Chains、ガイド、Preview、Export、`.ew2in` の読み込み、署名付き `.w2in` の生成、鍵生成、暗号化バックアップを確認した。外部通信と CSP 違反は無かった。
- 未実施: Wrangler の dry-run と `package-lock.json` の生成（この環境に Node.js / npm が無い。`.github/workflows/deploy-check.yml` で実行する）。復元 UI は非表示のファイル入力を DOM に再接続して確認した。
- 詳細: [Cloudflare Workers Static Assets への配信](13-cloudflare-deployment.md)。
