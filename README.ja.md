# EasyW2IN

[English](README.md) | [ポータル](https://kakuritu-p.github.io/W2IN-Family/)

ブラウザ上で自分用の W2IN Input パネルを作成できるビジュアルエディターです。UI を配置し、チェーンプログラミングで動作を設定し、プレビュー後に `.w2in` パッケージとして書き出せます。

- **こんな用途に**: バックエンドやアプリ実装を用意せずに、自分用の W2IN Input パネルを作りたい方。
- **できること**: ブラウザ編集、ローカルプロジェクト保存、プレビュー/サンドボックス、`.w2in` 書き出し（ブラウザ内署名対応）。

## はじめに

- **利用する**: <https://easy.w2in.workers.dev/>
- **状態**: 公開サイトは利用可能です。開発は継続中で、Release は代表の承認まで保留される場合があります。
- **動作環境**: モダンな Web ブラウザ
- **ライセンス**: Apache License 2.0

## 概要

EasyW2IN は静的 Web ツール（Cloudflare Workers Static Assets）です。プロジェクトデータはブラウザ内（IndexedDB）で管理されます。W2IN パッケージ（`.w2in`）のエクスポートと、ブラウザ内での署名に対応します。

## 主な機能

- **Project**: IndexedDB による複数プロジェクト管理、プロジェクトファイル（`.ew2in`）の入出力。
- **Designer**: Vertical/Horizontal/Grid/Free コンテナと、Button/Label/Slider/Switch/Text/D-Pad/Touchpad の配置。Joystick/Progress/Image は互換のため読み込めますが、通常パレットには表示されません。
- **Chains**: 条件・変数・待機・繰り返しを扱うイベント駆動ノードエディター。
- **Preview**: 生成した HTML/CSS/JS を sandbox iframe と模擬 W2IN SDK で実行します。Preview の挙動は実際の W2IN Runtime での動作を保証しません。
- **Export**: ビルド出力、アイコン、ブラウザ内 Ed25519 署名、`.w2in` パッケージ出力、自己検査。

## 互換性

| 項目 | 内容 |
| --- | --- |
| 参照 W2IN 仕様 | W2IN 1.0（`spec-v1.0` / commit `e1abd50`） |
| パッケージ形式 | `specVersion` 0.1 |
| セッションプロトコル | `protocolVersion` 1 |
| 生成パッケージの W2IN SDK | 0.1.0（本ツール向け最小実装） |

## 使い方

1. Web アプリを開いてプロジェクトを作成します。
2. Designer で Input UI を作り、Chains で動作を追加します。
3. Preview で sandbox 上の動作を確認します。
4. `.w2in` パッケージをエクスポートします（署名は設定に応じてブラウザ内で処理）。

## セキュリティと制限

- **Preview は Runtime と同一ではありません**: Preview は模擬 W2IN SDK を使います。実際の W2IN Runtime でも書き出したパッケージを確認してください。
- **開発中**: UI やプロジェクト形式は変更される場合があります。重要なプロジェクトはバックアップしてください。
- **ブラウザ内データ**: エクスポートしない限り、プロジェクトデータはブラウザストレージに保存されます。
- **検証範囲**: 開発時には Playwright smoke check とローカル静的配信で確認しています。詳細は docs を参照してください。

## 関連プロジェクト

- [W2IN Family ポータル](https://kakuritu-p.github.io/W2IN-Family/)
- [W2In](https://github.com/KAKURITU-P/W2In)
- [W2In-Pads](https://github.com/KAKURITU-P/W2In-Pads)

## ドキュメントと開発

- 開発ドキュメント: [docs/](docs/)
- 配備メモ: [docs/13-cloudflare-deployment.md](docs/13-cloudflare-deployment.md)
- 新しい URL へのプロジェクトと署名鍵の移行: [docs/14-origin-migration.md](docs/14-origin-migration.md)
- ローカル確認: `python -m http.server 8000` を実行し `http://localhost:8000/` を開く

## ライセンスと帰属

Apache License 2.0。[LICENSE](LICENSE) と [NOTICE](NOTICE) を参照してください。
