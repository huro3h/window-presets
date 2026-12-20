# flavor(版ごとの違いを差し込む口)

版ごとの違いを差し込む口(`flavor.js`)を触る・増やすときに読む。

各拡張のルートの `flavor.js` が default export するオブジェクト。`name` と `format` 以外はすべて省略できる。
省略したときの動きが、この拡張(Window Presets)の動きになる。

## 項目

| 項目 | 使う場所 | 中身 |
| --- | --- | --- |
| `name` | インポートのエラー文 | 表示名。画面の名前は manifest から取るので、ここはエラー文のためだけ |
| `format` | エクスポート・インポート | 形式名。エクスポートのファイル名の初期値にも使う。ログの接頭辞にも使う |
| `defaults` | 全体 | `enabled` と `presets` 以外の設定の既定値(`chrome.storage.sync`) |
| `resolve(presets, url, report)` | 判定 | 結果(`{ preset, by, pending, notLive }`)を返せばそれを使う。`undefined` なら URL だけで決める。`report` はそのタブの `page-report` |
| `migrate(presets)` | background の `onInstalled` / `onStartup` | 古い形式の設定を直した配列を返す。直すものが無ければ `null` |
| `newPreset()` | ポップアップの登録 | 新しい設定に足す項目 |
| `labels` | ポップアップ | `by` ごとの表示名。`url` は core が持つ |
| `statusText(r)` | ポップアップ | どの設定にも当たらないときの文。`undefined` なら既定の文 |
| `badges(p)` | ポップアップ | 設定の名前の横に出す札の文字列の配列 |
| `countText(p)` | ポップアップ | 設定の下の件数の文 |
| `namePlaceholder` / `urlPlaceholder` | ポップアップ / 設定画面 | 入力欄の例 |
| `popup(container, { save })` | ポップアップ | `#extra` に欄を足す。描き直しのたびに呼ばれる関数 `(settings) => void` を返す |
| `card(el, p, { update, presets, replaceAll })` | 設定画面 | カードの `.head-extra`(名前の右)と `.body-extra`(URL の下)に欄を足して配線する。`update(patch)` はその設定だけ、`replaceAll(list)` は全体を保存して描き直す |
| `shape(p)` | 設定画面 | 別タブでの変更で描き直すかの判定に足す文字列。欄の数や表示が変わる項目を入れる |
| `exportSettings(s)` / `importSettings(data)` | エクスポート・インポート | 設定の項目の書き出しと読み込み |
| `exportPreset(p)` / `importPreset(p, state)` | エクスポート・インポート | 設定ごとの項目。`state` は1回のインポートの間だけ共有される空のオブジェクト(「デフォルトは1つだけ」のような判定に使う) |
| `onApplied({ tabId, preset, settings })` | background | 当てたあと(自動とポップアップの「適用」の両方)。失敗しても無視される |

## 決めごと

- `flavor.js` はトップレベルで DOM や chrome API に触らない。service worker・ポップアップ・設定画面・Node のテストのすべてで import されるため
- 足す欄の HTML は flavor の中の固定の文字列から `<template>` で作る。ユーザーの入力を HTML に入れない
- 足した欄のスタイルは core の CSS にあるクラス(`.default-toggle`・`.switch`・`.caption` など)を使う
- content script から判定に使う情報を送るときは `chrome.runtime.sendMessage({ type: "page-report", report })`。core が `reports` に置き、判定し直す
- 差し込み口を増やしたら、この表と、取り込んでいる側の `flavor.js` を確かめる
