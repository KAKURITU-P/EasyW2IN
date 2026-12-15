# 検証記録

- 日付: 2026-12-15
- 環境: Windows / Deno（ローカル開発環境）/ OpenCode デスクトップの Chromium ブラウザ
- 対象: EasyW2IN 初期試作（formatVersion 1）

## 1. 自動テスト

実行:

```powershell
deno task test
```

結果: **47 tests passed / 0 failed**（`tests/`、約 3 秒）。

| ファイル | 件数 | 内容 |
| --- | --- | --- |
| `tests/ed25519.test.js` | 2 | RFC 8032 テストベクター 1、改変署名の拒否 |
| `tests/zip.test.js` | 8 | ZIP 往復、決定性、重複拒否、DEFLATE 読み込み、展開中サイズ上限、パス・アーカイブサイズ・ヘッダー整合性 |
| `tests/w2in.test.js` | 7 | 未署名/署名パッケージ、鍵不一致の拒否、改変検出、危険パス拒否、ID/entry 検証 |
| `tests/project.test.js` | 6 | プロジェクト ZIP 往復、資産欠落の fail-closed、壊れた接続、ID 再割当、厳密検証 |
| `tests/codegen.test.js` | 6 | エスケープ、Preview 専用フックの非混入、CSP、ダブルタップ遅延の条件、画像資産の同梱、ES2017 以降の API 不使用 |
| `tests/component-bindings.test.js` | 1 | ダブルタップ遅延の判定 |
| `tests/component-events.test.js` | 1 | コンポーネント・イベント対応表と実行時 bindings の一致 |
| `tests/chain-runtime.test.js` | 16 | 入力所有（session/source/run）、press/release の別 Run、複数所有者、tap 競合、キャンセル、権限剥奪、ポインタ、イベント値のテキスト送信、タイマー独立、非表示・再開、分岐、繰り返し、共通チェーン、ステップ上限 |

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

OpenCode デスクトップの Chromium で EasyW2IN を操作し、Export 画面から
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

## 6. 企画部監査への対応（2026-12-15）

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
