# W2IN 参照記録

- 作成日: 2026-12-15
- 対象: EasyW2IN 初期試作

## 1. 一次資料

| 資料 | 参照先 |
| --- | --- |
| W2IN リポジトリ | <https://github.com/KAKURITU-P/W2In> |
| 仕様ブランチ | <https://github.com/KAKURITU-P/W2In/tree/spec-v1.0-rc2/spec> |
| Wiki | <https://github.com/KAKURITU-P/W2In/wiki> |

ローカル確認用の保全コピー（開発環境のリポジトリ外資料）:

- W2In
- W2In.wiki
- W2In-Pads（パッケージ生成の実装参考）
- W2IN-AUDIT-2026-12-15（RC2 準備記録）

## 2. 参照コミット

| 版 | コミット | 内容 |
| --- | --- | --- |
| W2IN 1.0 RC2（`spec-v1.0-rc2`） | `59d2e1599350de19c4f02e1dd84b989027cdcef0` | RC2 の規範文書。EasyW2IN の基本参照。 |
| 最終整合修正候補（`spec/1.0-final-prep`） | `18a01dca20d321cc18a39aaa00b756be2d6915d0` | `spec/02` と `spec/07` の同期 ack 表現の整合。パッケージ形式の変更ではない。 |
| 確認時のローカル `main` | `c10eb74fc15940fa90ec1734f3b0822d45f803c` | 確認時点の main。RC2 以降の文書を含む。 |

`spec-v1.0-rc2` のタグは RC2 準備記録（`RC2-PREP-STATUS.md`）で `59d2e15` と記録されている。EasyW2IN は RC2 の規範内容を参照し、`18a01dc` の整合修正も差分確認のうえ参照する。仕様は正式制定前（Beta）であり、この記録は固定参照点であって W2IN の変更を意味しない。

Wiki のローカル保全コピーは Git 管理された作業ツリーではなかったため、Wiki はコミットではなく参照日とページ名で記録する。参照ページ:

- `Input-Development.md` / `Input-Development-EN.md`
- `Input-Events.md` / `Input-Events-EN.md`
- `Package-Format.md` / `Package-Format-EN.md`
- `Protocol.md` / `Protocol-EN.md`
- `Permissions-and-HostServices.md`
- `Integrity-and-Signing.md`
- `SDK-Reference.md`
- `Lifecycle-and-Storage.md`
- `Runtime-Security.md`
- `Specification-Overview.md`

## 3. バージョンの軸

| 軸 | 参照値 |
| --- | --- |
| W2IN 仕様 | 1.0 RC2（未正式制定） |
| パッケージ形式 `specVersion` | `0.1`（`0.1.N` も許容） |
| セッションプロトコル | `1` |
| SDK | 独立バージョン（0.x） |
| Runtime / 製品 | 独立バージョン |

EasyW2IN のプロジェクト形式バージョンは W2IN の `specVersion` とは別に管理する。

## 4. パッケージ形式の要点

`.w2in` は拡張子以外に独自ヘッダを持たない ZIP。

- 必須: ルート直下の `manifest.json` と、`entry` が指す HTML。
- 予約: `META-INF/`（署名）、`.w2in/`（展開後メタデータ）、`__w2in/`（Runtime 配信 SDK）。
- パス制約: 絶対パス、`..`、`\`、`:`、NUL、重複エントリを拒否。パス長 180 文字。
- 制限: `.w2in` 8 MiB、展開後 32 MiB、1 エントリ 8 MiB、ZIP 512 エントリ、manifest 64 KiB、権限 16 件。
- `manifest.json`: `specVersion`, `id`, `name`, `version`, `entry`, `protocol` が必須。`icon`, `description`, `publisher`, `developer`, `permissions`, `integrity` は任意。
- `integrity`: 任意。ある場合は `manifest.json` と `META-INF/` を除く全ファイルを過不足なく SHA-256 で列挙する。署名する場合は必須。
- 署名: `META-INF/publisher.json`（`algorithm: ed25519`, `keyId`, `publicKey`）と `META-INF/publisher.sig`（manifest バイト列への 64 バイト署名）。両方あり、または両方なし。
- 公開鍵はパッケージ内に同梱される。署名は「この鍵の持ち主が manifest を作った」ことと改変がないことを示すが、発行者が誰かは trust anchor なしでは保証しない。
- ビルドは決定的であるべき: キー順を安定化した JSON、ソートした ZIP エントリ、1980-01-01 固定タイムスタンプ。

EasyW2IN はこの形式を独立実装し、公式 Runtime を必要としない。参照実装の `PackageReader` を呼び出さない。

## 5. セッションプロトコル v1 の要点

- 1 メッセージ = 1 JSON オブジェクト。UTF-8。制御メッセージは 16 KiB 上限。
- `client.hello` の後に `session.ready`。入力は前面かつ停止していないセッションを要求する。
- 入力: `key.down/up/tap`, `text`, `pointer.move/button/click`, `wheel`, `display.touch`, `input.releaseAll`, `session.disconnect`, `ping`。
- ストレージ: `storage.get/set`、`requestId` で応答を対応付け。
- ホスト API: `document.open/save`, `haptic.pulse`, `clipboard.write`, `share.text`。
- ack は同期で 1 回。非同期イベントは別メッセージ。順序は保証されない。
- 押下解放は「後から押した順」、キー解放 → ボタン解放。切断時は解放 → disconnect → flush → 停止。
- 権限は「宣言 ∩ ユーザー承認 ∩ Runtime capability」。capability は権限付与ではない。
- ポインタ移動量は W2IN ポインタ単位。Input は transport の感度倍率を意識しない。

EasyW2IN の生成コードは `window.W2IN` SDK 面のみを使う。`requestId` の対応付け、ack の失敗処理、押下台帳、解放処理を自前で持つ。

## 6. SDK 面

`/__w2in/sdk.js` が提供する公開 API（`sdk/w2in-sdk.d.ts`）:

- 状態: `ready`, `session`, `display`, `transport`, `viewport`, `permissions`, `capabilities`, `heldModifiers`
- イベント: `on/off`（`ready`, `config`, `transport`, `viewport`, `permissions`, `released`, `storage`, `document`, `error`, `pong` など）
- 入力: `key.down/up/tap/chord`, `text`, `pointer.move/button/click/scroll/wheel`, `displayTouch`, `releaseAll`, `disconnect`
- ホスト: `storage.get/set`, `document.open/save`, `haptic.play`, `clipboard.write`, `share.text`
- `whenReady()`

EasyW2IN は SDK を同梱せず、Runtime が配信する `/__w2in/sdk.js` を参照する。Preview では同等の模擬 SDK を sandbox 内に注入する。

## 7. 変更しないもの

- W2IN の規格・SDK・Runtime・Box
- W2In-Pads その他の既存リポジトリ
- 既存の署名鍵・公開物

EasyW2IN は独自機能を W2IN Runtime に要求しない。規格への提案が必要な場合は、別途の合意を前提とする。
