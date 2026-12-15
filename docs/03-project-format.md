# プロジェクト内部形式

- 版: 0.1
- 形式識別子: `easyw2in-project`
- 形式バージョン: `2`

## 1. 二つの保存先

| 保存先 | 用途 | 内容 |
| --- | --- | --- |
| IndexedDB | 編集中の自動保存、複数プロジェクト | プロジェクト JSON + 資産バイナリ + 鍵 |
| プロジェクトファイル | 書き出し・持ち運び・バックアップ | ZIP（`project.json` + `assets/` + 任意の `README.txt`） |

拡張子は `.ew2in` を第一候補とする（未確定）。中身は ZIP であり、拡張子を変えても読める。

## 2. IndexedDB

データベース名: `easyw2in`

| ストア | キー | 値 |
| --- | --- | --- |
| `projects` | `project.id` | プロジェクト JSON（資産はメタデータのみ） |
| `assets` | `asset.id` | `{ id, projectId, name, mime, blob }` |
| `keys` | `key.fingerprint` | `{ fingerprint, keyId, seed, publicKey, createdAt }` |
| `settings` | 固定キー | UI 設定（言語、最後に開いたプロジェクトなど） |

秘密鍵は `keys` にのみ置き、プロジェクト JSON には公開鍵指紋と鍵 ID だけを記録する。

## 3. プロジェクト JSON

`project.json` の形:

```json
{
  "format": "easyw2in-project",
  "formatVersion": 2,
  "id": "prj_01J...",
  "name": "My Input",
  "createdAt": "2026-12-15T00:00:00.000Z",
  "updatedAt": "2026-12-15T00:00:00.000Z",
  "designer": {
    "viewport": { "width": 400, "height": 460, "aspect": "27:31" },
    "root": {
      "id": "n_root",
      "type": "vertical",
      "name": "Root",
      "children": [],
      "props": {},
      "style": {}
    }
  },
  "chains": {
    "nodes": [],
    "connections": []
  },
  "export": {
    "inputName": "My Input",
    "packageId": "dev.example.myinput",
    "version": "0.1.0",
    "developerName": "",
    "developerUrl": "",
    "publisherId": "",
    "publisherName": "",
    "description": "",
    "iconAssetId": null,
    "permissions": { "required": [], "optional": [] },
    "signing": { "keyFingerprint": null, "keyId": null }
  },
  "assets": {}
}
```

### 3.1 必須フィールド

- `format` は `easyw2in-project`。
- `formatVersion` は整数。未知のメジャー形式は読み込みを拒否する。
- `id`, `name`, `designer`, `chains`, `export`, `assets` は必須。
- 欠落した任意フィールドは既定値で補う。

### 3.2 Designer Node

```json
{
  "id": "n_...",
  "type": "button",
  "name": "Jump",
  "children": [],
  "props": { "label": "Jump" },
  "style": {
    "width": { "mode": "fill", "value": 100 },
    "height": { "mode": "content", "value": 48 },
    "padding": 8,
    "gap": 8,
    "background": "#1f2937",
    "color": "#f9fafb",
    "radius": 8,
    "fontSize": 14
  },
  "layout": { "x": 0, "y": 0 }
}
```

- `type`: `vertical` / `horizontal` / `grid` / `free` / `button` / `label` / `slider` / `switch` / `text-input` / `dpad` / `joystick` / `touchpad` / `progress`。
- `children`: コンテナのみ。
- `layout`: Free コンテナ内の座標。
- 未知の `type` は読み込み時にエラーとして報告し、勝手に削除しない。

### 3.3 Chain Node

```json
{
  "id": "c_...",
  "type": "event.button.tap",
  "x": 80,
  "y": 120,
  "params": { "sourceId": "n_...", "event": "tap" }
}
```

接続:

```json
{ "id": "e_...", "from": { "node": "c_a", "port": "out" },
  "to": { "node": "c_b", "port": "in" } }
```

- ノード・接続・パラメーター・エディター座標を保存する。
- 座標は表示用であり、実行意味論には影響しない。
- 接続はポート単位で一意（初期試作）。

### 3.4 資産

`assets` オブジェクトはメタデータのみ:

```json
"assets": {
  "asset_icon_...": {
    "id": "asset_icon_...",
    "name": "icon.png",
    "mime": "image/png",
    "size": 12345,
    "sha256": "…64 hex…",
    "path": "assets/asset_icon_...-icon.png"
  }
}
```

バイナリは IndexedDB の `assets` ストア、またはプロジェクト ZIP の `path` に置く。プロジェクト JSON に base64 を埋め込まない。

### 3.5 保存・読み込みの安全規則

- IndexedDB への保存・削除は `projects` と `assets` を 1 つの readwrite トランザクションで更新する。途中失敗時はロールバックする。
- インポート時は project ID と asset ID を再割当する。同じ project ID が既に存在する場合、明示承認があったときだけ同じ ID を使って置換し、承認が無ければ新しいプロジェクトとして保存する。
- 資産 ID はインポートのたびに再割当し、他プロジェクトの資産レコードを上書きしない。アイコンや画像ノードの参照も再割当に追従する。
- インポート前に、型、数値範囲、ノード種別、チェーンのパラメーター、資産参照、権限、署名指紋を厳密に検証する。不正なプロジェクトは開かない。
- 資産パスは `assets/<assetId>-<fileName>` に正規化し、絶対パス・`..`・重複を拒否する。

## 4. プロジェクトファイル（ZIP）

第一候補の拡張子: `.ew2in`

```
project.ew2in
├── project.json
├── assets/
│   └── asset_icon_...-icon.png
└── README.txt            (任意)
```

- ZIP エントリは保存（STORE）または DEFLATE。
- 読み込み時はアーカイブサイズ、展開中サイズ、エントリ数、パス、ローカル/中央ヘッダーの整合性、CRC、重複、末尾データを検査する。
- `project.json` は UTF-8、キー順は書き出し時に安定化する。
- パスは相対、`..`・絶対パス・バックスラッシュ・NUL を拒否。
- サイズ上限: プロジェクト全体 64 MiB、1 エントリ 16 MiB、エントリ数 1024。
- 未知のファイルは警告のうえ取り込まない（実行しない）。将来の拡張を壊さないよう、既知の `project.json` と `assets/` 以外は無視する。

## 5. バージョン管理とマイグレーション

- `formatVersion` は整数で増やす。
- 読み込み時: 既知の版なら読み込み、未知の新しい版は「この版の EasyW2IN では開けない」と表示して拒否する。
- 破壊的な変更はメジャー増加。追加フィールドは既定値で吸収する。
- マイグレーション関数は `migrations[from] -> to` として実装し、元データを保存したままコピーを変換する。
- 書き出しは常に現行版。
- 形式 1 → 2: `key.up` と `pointer.button(down: false)` の `scope` を `key`（全所有者解放）にする。形式 1 の動作を保ち、新規ノードは `self`。詳細と Runtime 側の動作変更は [入力意味と制作体験の改善](11-input-semantics-and-usability.md) を参照。
- 形式 1 のプロジェクトを開くと更新の通知を表示する。

## 6. Mermaid 出力

チェーンの説明用に、イベントからアクションへの流れを Mermaid の `flowchart TD` として出力する（一方向）。ノード ID は表示名に変換し、実行可能な意味論は持たせない。正本は JSON のみ。

## 7. W2IN パッケージとの関係

プロジェクト形式は EasyW2IN 独自であり、`.w2in` ではない。Export 時に Designer と Chains から `manifest.json`、`content/`、`assets/`、`META-INF/` を生成する。プロジェクトを `.w2in` として直接実行することはできない。

## 8. 互換性の約束

- 形式 1 のプロジェクトは形式 2 へ移行して読み込む（`key.up` などの解放範囲は従来の全所有者解放を保つ）。
- 追加フィールドは既定値で吸収する。
- 未知の Node type を含むプロジェクトは、既知部分を編集できるが、未知部分を削除・上書きしない。
- 将来 EasyW2IN を離れる場合でも、`project.json` と資産を取り出せば独立開発へ移行できる。
