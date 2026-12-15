# UI/UX 品質監査（2026-12-15）

対象: EasyW2IN 初期試作（Designer / Chains / Preview / Export / Projects）
方法: 実ブラウザで操作し、監査前後の画面を記録した。指摘は「実用上の理由を説明できるか」で判定し、
説明できない装飾・重複・ misleading な表示を削除または修正した。

## 1. 結論

監査前の UI は機能を網羅しているが、Card・角丸・グラデーション・影・常設の説明文が多く、
「開発環境」より「生成されたダッシュボード」に見える状態だった。監査後は、

- 面（surface）と区切り線を基本にした高密度なレイアウト
- 角丸・影・色の用途を限定したトークン化
- Designer / Chains の作業領域を圧迫しないツールバー
- 意味のある状態表示だけを残したヘッダー
- ライト／ダーク両テーマ

とした。機能とプロジェクトデータは変更していない。

## 2. 監査前

### Projects
![Projects before](audit-2026-12-15/before/projects.jpeg)

### Designer
![Designer before](audit-2026-12-15/before/designer.jpeg)

### Chains
![Chains before](audit-2026-12-15/before/chains.jpeg)

### Preview
![Preview before](audit-2026-12-15/before/preview.jpeg)

### Export
![Export before](audit-2026-12-15/before/export.jpeg)

## 3. 監査後

### Projects
![Projects after](audit-2026-12-15/after/projects.jpeg)

### Designer
![Designer after](audit-2026-12-15/after/designer.jpeg)

### Chains
![Chains after](audit-2026-12-15/after/chains.jpeg)

### Preview
![Preview after](audit-2026-12-15/after/preview.jpeg)

### Export
![Export after](audit-2026-12-15/after/export.jpeg)

### ライトテーマ（Designer / Export）
![Designer light](audit-2026-12-15/after/designer-light.jpeg)

![Export light](audit-2026-12-15/after/export-light.jpeg)

## 4. 発見した問題と対応

| # | 問題 | 対応 | 理由 / 制作環境への効果 |
| --- | --- | --- | --- |
| 1 | 背景・プロジェクトカード・Touchpad に意味のないグラデーション | フラットな面に変更。Touchpad は境界線と面で表現 | 装飾がコンテンツと競合していた。面の階層で情報構造を示す |
| 2 | ほぼすべての要素が 10–14px の角丸、Card の入れ子 | `3/5/7/9px` のトークンに整理。Card は結果・独立項目だけ | 角丸の乱用は階層を曖昧にし、テンプレート的な印象を与える |
| 3 | Export の「Section Card > Box > Row Card」の三重構造 | Section は見出し＋区切り線。結果だけ Card | 縦方向の無駄を減らし、入力と結果の境界を明確にした |
| 4 | 通常のパネルにも影・半透明 | 影は Modal / Toast / Preview frame のみ | 影を「浮いているもの」の意味に限定した |
| 5 | ヘッダーにキャッチコピー、Projects と重複するプロジェクトボタン、現在地バッジ | コピーは Projects へ移動。プロジェクト名は静的な文脈表示。バッジ削除 | ヘッダーはナビゲーションと状態に集中させた |
| 6 | 各画面のツールバーに常設の操作説明 | 削除。空状態の案内とツールチップに移動 | 一度読めば不要な説明が作業領域を占有していた |
| 7 | `INPUT 名` のような英字 uppercase と日本語の混在。Key ID まで大文字表示 | フィールドラベルの uppercase を廃止。Key ID は原表記 | 可読性と、大文字小文字を区別する識別子の正確さ |
| 8 | Inspector に「設定」が二重表示 | 外観セクションを「外観 / Appearance」に | 何を編集しているか明確にした |
| 9 | チェーンノードのヘッダーが下側まで角丸で、ノード全体も過剰な角丸 | 上辺だけ角丸の path。ノードは 6px | 小さな不整合だが、連続利用時の視覚的な雑さを減らす |
| 10 | Preview の capability が常時展開。エラー注入ボタンの表示が実動作と不一致。設定イベントが重複ログ | `<details>` に折り畳み。「権限をすべて解除」に改名。設定送信を 1 回にし、イベント要約を短縮 | 情報密度と誠実さ。ログを読みやすくした |
| 11 | ダークテーマのみ | テーマトークンとライトテーマを追加。ヘッダーで切替、設定を保存 | 要件にある両テーマの可読性。システム設定にも追従 |
| 12 | タッチ端末でボタンが小さい | `pointer: coarse` では最小 40px | タブレット・スマートフォンでの誤操作を減らす |
| 13 | Modal の Cancel / OK / Close が英語固定 | i18n 辞書に移動 | 日本語 UI の一貫性 |
| 14 | 権限の説明が英語固定 | 表示と自動入力時に日本語／英語へローカライズ。値は編集可能 | 制作者が権限の意味を理解できる |
| 15 | 未使用の export・重複ヘルパー・死んだコード | 削除。`deno lint` を clean に | 保守性。次に触る人が迷わない |
| 16 | アニメーション低減設定への配慮なし | `prefers-reduced-motion` で無効化 | アクセシビリティ |

## 5. 意図的に残したもの

- **チェーンノードの分類色**: イベント／アクション／制御／変数／共通チェーンを色で区別する。装飾ではなく操作の手がかり。
- **Designer のデバイス枠内のダーク表示**: 編集対象の Input 自身の外観をプレビューしている。エディターのテーマとは独立。
- **Projects のカード**: プロジェクトは独立した単位であり、Card として見せる理由がある。
- **コードフォント**: パッケージ ID、指紋、ノード ID、ログなど、文字単位の比較が必要な情報。
- **5 つのナビゲーション**: Project / Designer / Chains / Preview / Export は製品の主要機能。
- **パレットのグリフ**: 部品種別の走査を助ける。ただし絵文字依存は将来見直し可能。

## 6. 意図的に変更しなかったもの

- ページ・ポップアップ、任意画像の資産管理など、未実装機能の追加。
- モバイル向けの全面的なレイアウト再設計（実機確認が必要）。
- 特定製品の外観の模倣。
- W2IN の Input 自体の見た目（`input-css.js`）。これは生成物の外観であり、エディターのテーマとは別。

## 7. 動作確認

- `deno task test`: **27 passed / 0 failed**。
- `deno lint`: **clean**。
- ブラウザ: 全主要画面で console error なし。テーマ切替、言語切替、Inspector、Chains の接続、
  Preview の実行と権限拒否、Export の署名付き `.w2in` 生成を再確認。
- 生成パッケージは W2In-Pads の参照 Inspector（`tools/inspect_w2in.py`）で署名・整合性 OK。

## 8. 残る課題

- 実機・タブレット・スマートフォンでのタッチ操作と表示は未検証。
- スクリーンリーダーによる監査は未実施。
- Projects / Designer / Chains の空状態の案内は最小限。実際の初心者テストで改善する。
- 多数ノード時のパフォーマンスとミニマップは未対応。
- ライトテーマは主要画面で確認したが、全状態（エラー、Modal、ログの全種別）の網羅確認は今後の課題。
