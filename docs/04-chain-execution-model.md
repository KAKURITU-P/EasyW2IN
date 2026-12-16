# Chains 実行モデル

- 版: 0.1
- 対象: EasyW2IN の Chains（イベント駆動グラフ）と生成 Runtime

## 1. 基本概念

Chains はノードとポートの有向グラフである。

- **イベントノード**: 実行の開始点。入力ポートを持たない。
- **アクションノード**: 入力ポート `in` と出力ポート `out` を持つ。
- **制御ノード**: `if`（`true` / `false`）、`repeat`（`body` / `done`）、`wait`（`out` は非同期継続）。
- **変数ノード**: セッション変数を設定する。
- **共通チェーン**: `group.start`（名前付き入口）と `call`（呼び出し）。`call` は戻り先をスタックに積み、グループ入口へ遷移する。

初期試作では、各出力ポートから出る接続は 1 本、各入力ポートへ入る接続も 1 本に制限する。並行実行は「複数のイベントがそれぞれ Run を開始する」ことで表現する。同じイベントノードに複数の Run が同時に入ることもある。

## 2. 実行単位

```
Event (component / timer / lifecycle)
   │
   ├─ matching event node A ──► Run A (context, variables view, key ledger owner)
   └─ matching event node B ──► Run B
```

- **Run**: 1 回のイベントから始まる実行。固有の `runId`、現在ノード、コールスタック、繰り返しフレーム、タイマー集合、保持入力集合を持つ。
- **Session**: 1 回の Input 実行。セッション変数、キー台帳、アクティブ Run 集合、タイマーを共有する。
- 変数は Session 共有。同時 Run の書き込みは last-write-wins であり、読み書きの原子性は保証しない。この競合を設計上明記する。
- イベントペイロード（`event.value`, `event.dx` など）は Run 固有で、他 Run へ漏れない。

## 3. イベント

| イベント | 発生元 | ペイロード |
| --- | --- | --- |
| `press` | button, dpad, touchpad, joystick | `sourceId`, `direction?`, `x?`, `y?` |
| `release` | 同上 | `sourceId`, `direction?`, `x?`, `y?` |
| `tap` | button, touchpad | `sourceId`, `x?`, `y?` |
| `longPress` | button, touchpad | `sourceId`, `x?`, `y?` |
| `doubleTap` | button, touchpad | `sourceId`, `x?`, `y?` |
| `flick` | touchpad, joystick | `sourceId`, `dx`, `dy`, `direction` |
| `drag` | touchpad, joystick | `sourceId`, `dx`, `dy` |
| `change` | slider, switch, text-input | `sourceId`, `value` |
| `timer` | タイマー | `tick` |
| `start` | セッション開始 | `timestamp` |
| `stop` | ページ終了 | `timestamp` |
| `session` | transport 状態変更 | `state`, `detail?` |
| `cancel` | 操作キャンセル | `sourceId`, `reason?` |

イベントノードの `sourceId` が空なら全コンポーネント、指定時はそのコンポーネントのイベントだけに一致する。

長押しは汎用イベントとして提供する。VN 固有の長押し進捗アニメーションやセーブ/ロード専用部品は提供しない。特定用途の演出は汎用部品と Chains の組み合わせで作る。

## 4. インタープリター

Run は 1 ノードずつ処理する。

```
step(run):
  if run.cancelled or steps > MAX_TOTAL_STEPS: finish(run, "limit")
  node = nodes[run.current]
  switch node.type:
    event:      next = edge(out)
    action:     perform(node); next = edge(out)
    wait:       schedule(node.ms, () => { run.current = edge(out); step(run) }); return
    if:         next = condition(node) ? edge(true) : edge(false)
    repeat:     frame = frames[node.id] or { remaining: eval(node.count) }
                if frame.remaining > 0: frame.remaining--; frames[node.id]=frame; next=edge(body)
                else: delete frames[node.id]; next=edge(done)
    setVar:     variables.set(node.name, eval(node.value)); next=edge(out)
    group.start:next = edge(out)
    call:       if depth < MAX_CALL_DEPTH: push(return=edge(out)); next = groupEntry(node.group)
                else: error("call depth"); finish(run)
    end:        if callStack non-empty: next = pop(); else finish(run)
  run.current = next
  steps++
  if steps % SLICE_STEPS == 0: yield via setTimeout(0); return
  step(run)
```

- ノード処理は同期的に行い、`wait` だけが Run を中断する。
- 1 スライス `SLICE_STEPS = 500`。これを超えたら `setTimeout(0)` で制御を返し、UI のフリーズを防ぐ。
- Run 全体の `MAX_TOTAL_STEPS = 100000`。超過した Run はキャンセルし、エラーログを残す。
- `repeat` の回数は 0〜1000 に丸める。負値・非数は 0。
- コール深さは 16。再帰はステップ上限と深さ上限で停止する。
- `wait` は 10〜600000 ms に丸める。0 は 10 ms。

## 5. 値の表現

任意 JavaScript は使わない。値は次のいずれか。

```json
{ "mode": "literal", "value": 10 }
{ "mode": "event", "path": "dx" }
{ "mode": "variable", "name": "speed" }
```

- `literal`: 数値・文字列・真偽値。
- `event`: 現在 Run のイベントペイロードのフィールド。
- `variable`: セッション変数。未定義は `null`。
- 式評価・文字列補間・関数呼び出しは行わない。
- 型変換は比較と数値演算の範囲で明示的に行う。

## 6. 変数

- 型: number, string, boolean, null。
- 名前: `^[A-Za-z_][A-Za-z0-9_.-]{0,63}$`。
- Session 終了時に破棄する。初期試作では永続化しない。
- `setVar` は同期的に上書きする。複数 Run の同時更新は last-write-wins。

## 7. 入力の所有権（キー台帳）

押しっぱなしを防ぐため、Session がキーとポインタボタンの所有者集合を持つ。所有者は Run ではなく、入力の寿命を表す。

```
keyOwners:    Map<code, Set<ownerId>>
buttonOwners: Map<"left"|"right", Set<ownerId>>
ownerId:
  source:<componentId>[:<direction>]   コンポーネントの操作期間
  run:<runId>                          チェーン実行の期間
  session:<runId>                      明示解放まで（Run 終了後も残る）
```

- `key.down` は `hold` パラメーター（`source` / `session` / `run`）で所有者を選ぶ。新規ノードの既定は `source`。`pointer.button` の down も同様。
- 最初の所有者だけ `W2IN.key.down(code)`（または `pointer.button(button, true)`）を送る。同じ所有者の二重 down は無視する。
- 最後の所有者が外れたときだけ up を送る。ack が `ok:false` なら所有者に追加しない。
- `key.up(code)` の `scope`:
  - `self`（既定）: その Run が持つ `run:<runId>` と `session:<runId>` だけを解放する。
  - `key`: そのキーの全所有者を解放する。別チェーンから意図的に保持を解除する場合に使う。
- `key.releaseAll`: キーとポインタボタンのすべてを解放する。セッション全体の安全停止用。
- コンポーネントの pointerup / pointercancel は、そのコンポーネントの `source` 所有者を解放する（bindings が呼ぶ）。
- Run の終了・キャンセル時は、その Run の `run:<runId>` 所有者だけを解放する。`session:<runId>` / `source` 所有者は、明示解放・操作終了・Session 終了まで残る。
- `key.tap` は同じキーが保持中なら送らない（`key_already_held` をログに残す）。
- `visibilitychange`（hidden）、transport 切断、権限剥奪、`input.released` 受信、Session 終了時は `W2IN.releaseAll()` を呼び、台帳を空にする。Runtime が既に解放した場合は台帳だけを空にして再送しない。
- 取得順は `holdOrder` に記録する。単一キーの解放は最後の所有者が外れたときに行い、一括解放は W2IN Runtime の `releaseAll` に委ねる。

イベントノードの `direction` は payload の `direction` と一致する場合だけ Run を開始する。

## 8. キャンセルとタイマー

- Run キャンセル時:
  1. 保留タイマーをすべて `clearTimeout` / `clearInterval`。
  2. その Run が所有する `run:<runId>` 入力を解放する。
  3. 以降の `step` 呼び出しを無視する。
- 操作キャンセル（pointercancel など）は bindings が `source` 所有者だけを解放する。チェーンで追加の保持を片付ける場合は `key.up` / `pointer.button(down: false)` の `self` を使う。`key.releaseAll` は緊急停止用で、通常のキャンセルには使わない。
- `key.releaseAll`、権限剥奪、外部からの入力解放は「全入力解放」として扱い、実行中の Run と、次の操作が始まるまでの入力発生をブロックする。新しいコンポーネント操作で再開する。通常の操作終了やキャンセルではブロックしない。
- 入力元の操作終了後に `source` 保持を取得しようとする Run は拒否される。意図的な遅延マクロは `run` / `session` 保持を使う。
- `timer` イベントノードはそれぞれ独立した `setInterval` と tick を持つ。発火は `{tick, timerNodeId}` を運び、該当ノードだけが Run を開始する。
- ページ非表示時は timer を停止して入力を解放し、表示時に再開する。停止中の tick は補完しない。
- Session 終了時は timer をすべて停止する。
- `wait` のタイマーは Run 固有。
- ページ終了時は `stop` イベントを発火してから全 Run をキャンセルする（stop チェーンにも実行上限を適用する）。

## 9. 権限・エラー

- SDK の ack が `ok:false` の場合、`code`, `permission`, `detail` をログに残す。
- 権限拒否は Run を必ずしも停止しない。Input の送信だけが行われない。
- `NOT_ACTIVE` / `NOT_CONNECTED` は入力エラーとして記録し、押下台帳には追加しない。
- 未知の ack コードは安全に無視し、ログに残す。
- ノード実行中の例外は、その Run のみキャンセルし、他 Run と Session を継続する。

## 10. 並行性の上限

| 項目 | 上限 |
| --- | --- |
| 同時アクティブ Run | 32 |
| 1 Run の総ステップ | 100,000 |
| 1 スライスのステップ | 500 |
| wait 1 回 | 600,000 ms |
| repeat 1 入口 | 1,000 回 |
| コール深さ | 16 |
| セッション変数 | 256 個、値は各 64 KiB 以下 |
| イベントログ | 直近 500 件（Preview） |

Run 上限を超えたイベントは破棄し、ログに残す。入力の連続イベントで上限に達した場合も、Runtime 自体のレート制限（400 msg/s）を超えないよう SDK に委ねる。

## 11. 生成コードの構造

生成パッケージは次の分離を持つ。

- `index.html`: 画面構造。
- `style.css`: 見た目。
- `chain-runtime.js`: 上記の汎用インタープリター（IIFE、DOM 非依存）。
- `app.js`: コンポーネントのイベント結線、チェーン JSON、起動処理。

`chain-runtime.js` は `window.EasyW2INRuntime.createRuntime({...})` を公開する。任意コードを評価する API（`eval`, `new Function`）は持たない。

## 12. Preview との関係

Preview は生成コードを sandbox iframe で実行し、`window.W2IN` だけを模擬 SDK に差し替える。チェーン実行系は本番生成物と同じ `chain-runtime.js` を使う。Preview 固有のデバッグ報告（変数、押下キー）は、Preview 時のみ注入する `window.__easyw2inDebug` 経由で行い、Export 物には含めない。

Preview の成功は実 Runtime の適合性を保証しない。実機の Viewport、権限 UI、transport の挙動は別に検証する。

## 13. 初期実装範囲

実装済みのノードは `docs/06-roadmap.md` を参照。共通チェーンは設計に含めるが、初期試作の実装状況は同文書に記録する。
