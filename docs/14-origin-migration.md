# 公開先の移行（プロジェクトと署名鍵）

- 日付: 2026-12-18
- 新公開先: <https://easy.w2in.workers.dev/>
- 旧公開先: <https://easyw2in.kakuritux99a.f5.si/>（当面維持。削除・強制転送は代表者の承認まで行わない）
- 製品名: EasyW2IN（変更しない）

## 日本語

### なぜ手動で移行するのか

EasyW2IN はプロジェクトと署名鍵をブラウザの IndexedDB に保存する。IndexedDB は**オリジンごと**に分かれており、旧 URL と新 URL は別のオリジンである。データは自動では移動しない。旧 URL のデータは、利用者が消すまでそのブラウザに残る。

### 手順

1. 旧 URL <https://easyw2in.kakuritux99a.f5.si/> を開く。
2. 移行するプロジェクトごとに、プロジェクト画面の「プロジェクトを書き出す」で `.ew2in` を保存する。
3. Export 画面の「署名」から「暗号化バックアップ」を実行し、鍵のバックアップ JSON を保存する。パスワードは別の場所に控える。
4. 新 URL <https://easy.w2in.workers.dev/> を開く。
5. プロジェクト画面の「プロジェクトを読み込む」で `.ew2in` を読み込む。同じプロジェクト ID がある場合は、置換するか複製するかを確認される。
6. Export 画面の「バックアップから復元」で鍵を復元し、各プロジェクトの署名鍵として選択する。
7. Preview と Export で動作を確認する。
8. 旧 URL のデータは、確認が終わるまで削除しない。

### 注意

- 自動同期はない。別のブラウザ・プロファイル・端末では、それぞれで移行する。
- 鍵の指紋が一致することを確認する。一致しないバックアップは読み込まない。
- バックアップのパスワードを失うと鍵は復元できない。EasyW2IN は鍵を再生成しない。
- インポート時はプロジェクト ID と資産 ID が再割当される。元のプロジェクトは上書きされない。
- 署名鍵はブラウザ内に平文で保存される。バックアップは必ず別媒体に保管する。

## English

### Why the move is manual

EasyW2IN stores projects and signing keys in the browser's IndexedDB. IndexedDB is **per origin**, and the old and new URLs are different origins. Nothing moves automatically. Data at the old URL stays in that browser until you delete it.

### Steps

1. Open the old URL <https://easyw2in.kakuritux99a.f5.si/>.
2. For each project, use "プロジェクトを書き出す" (Export project) on the Projects screen and save the `.ew2in` file.
3. In the Export screen, open Signing → "暗号化バックアップ" (Encrypted backup) and save the key backup JSON. Keep the password separately.
4. Open the new URL <https://easy.w2in.workers.dev/>.
5. Use "プロジェクトを読み込む" (Import project) on the Projects screen to import each `.ew2in`. If a project ID already exists, EasyW2IN asks whether to replace or keep both.
6. In the Export screen, use "バックアップから復元" (Restore from backup) to restore the key, then select it as the signing key for each project.
7. Check Preview and Export.
8. Do not delete the old origin's data until you are satisfied.

### Notes

- There is no automatic sync. Repeat the migration for each browser, profile and device.
- Check that the key fingerprint matches. Do not restore a backup whose fingerprint differs.
- If the backup password is lost, the key cannot be restored. EasyW2IN never regenerates a key silently.
- Importing remaps project and asset IDs; the original project is not overwritten.
- The signing key is stored unencrypted in the browser. Keep backups on separate media.
