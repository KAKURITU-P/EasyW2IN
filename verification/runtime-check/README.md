# 実 W2IN Runtime 検証用の成果物

- 日付: 2026-12-16
- 対象コミット: 作成時点の `main`（このディレクトリの成果物を追加したコミット）
- 参照規格: W2IN 1.0（`spec-v1.0` / `e1abd50`）
- 署名状態: **3 つとも未署名**（署名鍵を選択していない。既存の署名鍵は変更・破棄していない）
- 実機・ADB: 未操作。インストールも行っていない。

これらは EasyW2IN の通常の制作 UI と Export 機能から生成した。生成コードの手動編集やサンプル専用の処理はしていない。

## 1. 成果物

| Input | EasyW2IN プロジェクト | W2IN パッケージ | パッケージ ID | 版 |
| --- | --- | --- | --- | --- |
| VN Pad | `vn-pad.ew2in` | `vn-pad.w2in` | `dev.kakuritu.vnpad` | 0.1.0 |
| Shortcut Pad | `shortcut-pad.ew2in` | `shortcut-pad.w2in` | `dev.kakuritu.shortcutpad` | 0.1.0 |
| Touchpad | `touchpad.ew2in` | `touchpad.w2in` | `dev.kakuritu.touchpad` | 0.1.0 |

`.ew2in` は EasyW2IN のプロジェクトファイル（ZIP、`project.json` と資産）で、Projects 画面から書き出した。`.w2in` は Export 画面の「未署名で生成」から生成し、ダウンロードした。

### SHA-256

```
shortcut-pad.ew2in  7cf7d809e5a899caec4642f31826cbf3b3c1640d5d0eb3581db36c8e8b6e1d1f  14473
shortcut-pad.w2in   0961fa57775ef8e91aaf0836ce49fb234539dfa5b31dd70fb1409f1a26d66cfc  56043
touchpad.ew2in      5e0d92042cac091a94d4b78054990b8ea817747ab406a6514bc6b5299f446145  13215
touchpad.w2in       1c095b9210113f43d0d9499fc66a1ff69ba5057259089113a320f94d6e5a37a1  55897
vn-pad.ew2in        5472601c0a66dd92b6ade582c43a3433d220e9b774e7581ff1851999fb26fb61  19806
vn-pad.w2in         ded0ac0d52e2b324271b0ba463602aea92367e13070491036e6554662cd9d4f4  59620
```

## 2. 必要な権限

| Input | 必須権限 |
| --- | --- |
| VN Pad | `input.keyboard`, `input.text` |
| Shortcut Pad | `input.keyboard` |
| Touchpad | `input.pointer`, `input.scroll` |

任意権限は要求していない。

## 3. 期待する操作と入力結果

### VN Pad

| 操作 | 期待結果 |
| --- | --- |
| 「次へ」をタップ | `Enter` |
| 「履歴」をタップ | `H` |
| 「オート」をタップ | `A` |
| 「セーブ」をタップ | `F5` |
| 「セーブ」を長押し（500 ms 以上） | `S`（タップは出ない） |
| 「ロード」をタップ | `F9` |
| 「ロード」を長押し | `L` |
| 「スキップ」を押している間 | `Ctrl` を保持。離すと解放 |
| 十字キーを押す | 対応する矢印キーを保持。離すと解放 |
| 名前を入力して Enter | 入力値の全文を 1 回だけ送信。IME 変換中は送信しない |

### Shortcut Pad

| 操作 | 期待結果 |
| --- | --- |
| Shift L / Shift R を押す | `Shift` を 1 回だけ保持。片方を離しても他方が押されていれば保持。最後の 1 つを離すと解放 |
| Ctrl を押している間 | `Ctrl` を保持。離すと解放 |
| Ctrl を押しながら「コピー」 | `Ctrl+C` |
| 「貼付」をタップ | `V` |
| 「全選択コピー」をタップ | `Ctrl` down → `A` → `C` → 自分の `Ctrl` hold を解放。Ctrl ボタンを同時に押している場合、その保持は残る |

### Touchpad

| 操作 | 期待結果 |
| --- | --- |
| 面をドラッグ | 移動量に応じたポインタ移動。ドラッグ中は左ボタンを保持し、終了で解放 |
| 面をタップ | 左クリック |
| 面を長押し | 右クリック（左ボタンを伴わない） |
| スクロール量スライダー | `wheel(0, 値)` |
| 「左クリック」「右クリック」 | それぞれ左／右クリック |
| 操作のキャンセル | その操作が保持した入力を解放。セッション全体の `releaseAll` は呼ばない |

## 4. 実機での確認手順

1. リポジトリから `.w2in` を取得し、SHA-256 を確認する。
2. 代表者の通常の方法で W2IN Box にインストールする（ADB は使わない）。
3. 表示された権限を確認して許可する。
4. テキストエディターなど、キー入力を確認できる対象に接続する。
5. 上の表の操作を行い、対象側の入力と W2IN Box のログを記録する。
6. Touchpad はポインタとスクロールを確認できる対象で行う。
7. 相違があれば、パッケージ ID、版、SHA-256、操作、期待値、実際値を記録する。

## 5. 検証結果

- 公式 manifest Schema（W2IN 1.0、`e1abd50` の `schemas/manifest.schema.json`）: 3 つとも **VALID**
- パッケージ検査（EasyW2IN `inspectPackage`）: 3 つとも `ok`。ZIP 6 エントリ、manifest 有効、5 ファイルの整合性を確認、**未署名**
- 自動テスト `tests/verification-artifacts.test.js`: プロジェクトの読み込み・厳密検証、パッケージの整合性・ID・権限を確認
- 実 W2IN Runtime / 実機: **未検証**

---

W2IN の Runtime・SDK・規格は EasyW2IN の成果物ではない。この検証は EasyW2IN の生成物を実 Runtime で確かめるためのものであり、適合性の認定ではない。
