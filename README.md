# EasyW2IN

W2IN向けビジュアルInput制作ツール（Visual W2IN Input Editor）

公開URL: <https://easyw2in.kakuritux99a.f5.si/>

EasyW2IN は、プログラミング経験が少ない利用者でも、GUI とチェーンプログラミングで独自の W2IN Input を制作できる Web ベースの開発環境です。アカウント不要、専用バックエンド不要で、制作データの処理はブラウザ内で完結します。

開発者: KAKURITU-P

## 状態

初期開発中の試作です。正式 Release は代表者の承認まで保留しています。Interface と Project 形式は変更される場合があります。

## 主な機能

- **Project** - IndexedDB による複数プロジェクト管理、プロジェクトファイル（`.ew2in`）への入出力。データはブラウザ内で管理する
- **Designer** - Vertical / Horizontal / Grid / Free コンテナと、Button / Label / Slider / Switch / Text / D-Pad / Touchpad の配置（Joystick / Progress / Image は既存プロジェクトとの互換のため読み込めるが、初期パレットには出さない）
- **Chains** - イベント駆動のノードエディター。分岐、変数、待機、繰り返し
- **Preview** - 実際に出力する HTML/CSS/JS を sandbox iframe と模擬 W2IN SDK で実行。Preview の成功は実 W2IN Runtime への適合を保証しない
- **Export** - 権限の抽出、アイコン、Ed25519 署名（ブラウザ内で処理）、`.w2in` パッケージ生成と自己検査

## W2IN 参照

- 参照仕様: W2IN 1.0（`spec-v1.0` / commit `e1abd50`）
- パッケージ形式: `specVersion` 0.1
- セッションプロトコル: `protocolVersion` 1
- 詳細: [W2IN 参照記録](docs/w2in-reference.md)

W2IN の規格・Runtime・SDK はこのリポジトリに含みません。EasyW2IN 独自の機能を W2IN Runtime に要求しません。

## 起動

ビルドは不要です。任意の静的 HTTP サーバーでリポジトリ直下を配信してください。

```powershell
python -m http.server 8080
# http://localhost:8080/
```

`file://` では ES Modules と IndexedDB が制限されるため、HTTP で起動してください。

## テスト

Deno を使用します。

```powershell
deno task test
```

## 構成

```
index.html            アプリの入口
src/core/             プロジェクト、W2IN、ZIP、暗号、保存
src/ui/               Designer / Chains / Preview / Export
src/runtime/          生成パッケージに同梱するチェーン実行系
src/lib/              i18n などの小さな共通処理
vendor/               サードパーティ（ライセンス同梱）
styles/               アプリのスタイル
docs/                 設計・検証記録
tests/                Deno テスト
```

## ドキュメント

- [基本設計](docs/01-basic-design.md)
- [技術選定](docs/02-technology-selection.md)
- [プロジェクト形式](docs/03-project-format.md)
- [Chains 実行モデル](docs/04-chain-execution-model.md)
- [セキュリティ設計](docs/05-security-design.md)
- [ロードマップ](docs/06-roadmap.md)
- [検証記録](docs/07-verification.md)
- [未決定事項・制限事項](docs/08-open-questions.md)
- [UI/UX 品質監査](docs/09-ui-audit.md)
- [コンポーネント設計の再評価](docs/10-component-design-review.md)
- [入力意味と制作体験の改善](docs/11-input-semantics-and-usability.md)
- [署名鍵の保存と配信オリジン](docs/12-key-storage-and-origin.md)
- [Cloudflare Workers Static Assets への配信](docs/13-cloudflare-deployment.md)
- [W2IN 参照記録](docs/w2in-reference.md)

## セキュリティ

- 秘密鍵はブラウザ内で生成し、外部へ送信しません。プロジェクトや `.w2in` には同梱しません。
- Preview は `sandbox="allow-scripts"` の iframe で実行し、親のデータやネットワークへアクセスできないようにします。
- 生成や署名は安全性の証明・公式認定ではありません。

詳細: [セキュリティ設計](docs/05-security-design.md)

## ライセンス

Apache License 2.0（`LICENSE`）。生成物のライセンスは制作者が選択できます。同梱ライブラリの条件は `NOTICE` を参照してください。
