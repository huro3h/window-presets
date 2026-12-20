---
name: window-presets
description: Window Presets(登録した URL を開いたらウィンドウの位置とサイズを自動で合わせる Chrome 拡張)と、その共通部分 core を改修・デバッグするときに使う。core を submodule で取り込む別の拡張から core を触るときもこれを読む。
---

# Window Presets 開発メモ

## 読み方

| 読むとき | 読むファイル |
|---|---|
| 版ごとの違いを差し込む口(`flavor.js`)を触る・増やすとき | `references/flavor.md` |
| 動作を確かめるとき | `references/testing.md` |

## 2つの拡張と core

このリポジトリは汎用の拡張 **Window Presets** そのもので、同時に共通部分 **core**(`core/`)の置き場でもある。
別の拡張が、このリポジトリを git submodule で取り込み、core の上に自分の判定や欄を足している(取り込み側の名前と場所は、
取り込み側の skill に書いてある)。

- 依存は取り込み側 → このリポジトリの一方向。**core とこのリポジトリには、取り込み側に固有の名前・判定・説明を書かない。**
  このリポジトリを clone した人に取り込み側の中身が見えないようにするため(1つのリポジトリにまとめなかった理由も同じ)
- 取り込み側に要る違いは、core に直接書くのでなく、汎用の差し込み口(flavor)を足して取り込み側の `flavor.js` で埋める
- core を変えたら、取り込み側の submodule を進めてテストと E2E を流す。差し込み口の形を変えたら取り込み側の `flavor.js` も合わせる

## 名前と色

表示名 `Window Presets`、リポジトリ `window-presets`、エクスポートの形式名 `window-presets`。
色はワークスペースの既定の青(アイコン `#1A73E8`)。ポップアップ・設定画面の `--accent` は `theme.css` に置く。
アイコンはタイトルバー付きの窓に斜めの矢印。

## コードにコメントを書かない

JS・CSS・HTML・テストにコメントは書かない。設計の理由やハマりどころはこのスキルに書く。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `manifest.json` | この拡張の manifest。popup・options・service worker は `core/` のものを直接指す |
| `flavor.js` | この拡張の名前と形式名だけ。差し込み口は何も埋めていない |
| `theme.css` | `--accent` の色 |
| `core/rules.js` | 設定の既定値、URL パターンの判定、候補の選び方、エクスポート・インポート。chrome API に依存しない(Node から単体テストする) |
| `core/background.js` | service worker。タブの遷移・切り替えを見て、当たったらウィンドウの位置とサイズを変える |
| `core/popup.*` | 今のウィンドウの登録、今のタブの URL の紐づけ、適用・上書き |
| `core/options.*` | 名前・位置とサイズ・URL の編集と削除、カードのドラッグでの並べ替え(= 優先度)、エクスポート・インポート |
| `core/export-file.js` | エクスポート先(選んだフォルダ + ファイル名)への上書き。Bookmark Set Opener と同じもの(ファイル名の初期値は `<形式名>-<ブラウザ>.json`) |

### core が各拡張の部品を読む仕組み

core の HTML は `/theme.css`、core の JS は `/flavor.js` を**拡張機能のルートからの絶対パス**で読む。
submodule の中の core からでも、取り込んだ側のルートにある `flavor.js` と `theme.css` が読まれる。
相対パス(`../flavor.js`)にすると、取り込み側では submodule の中にあるこのリポジトリの `flavor.js` を読んでしまう。

- `core/rules.js` だけは `/flavor.js` を import しない(Node のテストでは `/` がファイルシステムの根になる)。flavor は引数で受け取る
- タイトル・見出しは `chrome.runtime.getManifest().name` から入れる。HTML に名前を書かない

## ストレージ

- `chrome.storage.sync`: `enabled`(既定 true)、`presets: [{ id, name, left, top, width, height, urls: [] , ...flavor の項目 }]`、flavor の `defaults` の項目。**配列の順が優先度**(先頭ほど優先)
- `chrome.storage.session`: `applied: { [windowId]: presetId }` — ウィンドウごとに最後に当てたプリセット
- `chrome.storage.session`: `reports: { [tabId]: report }` — content script からの最新の報告(`page-report` メッセージ)。判定とポップアップが flavor の `resolve` に渡す。この拡張では content script が無いので空

## 中心にある設計判断

### 「設定(位置とサイズ)」に URL をぶら下げる

見せ方ごとに1つの位置とサイズがあり、そこに URL を足していく使い方なので、URL ごとに位置とサイズを持たせず、
プリセット1つに URL を複数紐づける形にした。登録は数値を打たせず、今のウィンドウから `chrome.windows.getCurrent()` で読み取る。

### 当てるのは「当たるページに来たとき」の1回だけ

対象はアクティブなタブ(`tab.active`)。`tabs.onUpdated`(`changeInfo.url`)と `tabs.onActivated`、content script からの
`page-report` で判定する。SPA の pushState でも `changeInfo.url` は来る。

毎回当てると、適用後に手で調整したウィンドウが同じサイト内の遷移のたびに戻されて邪魔になる。そこでウィンドウごとに
`applied` を持ち、**同じプリセットなら当て直さない**。当たらないページがアクティブになったら `applied` を消すので、
他のページを挟んで戻ってくれば、また当たる。ウィンドウを閉じたら消す。判定が `pending` の間は `applied` を消さない。

元のサイズへ戻す機能は付けていない。付けるなら、当てる直前の位置とサイズを `applied` と一緒に持つ。

### イベントは1本の列で処理する

`/other` → `/target` のように遷移が続くと、「当たらない」判定の `applied` 消去と、「当たる」判定の読み取りが
並行すると入れ違い、再適用されなくなる。そのため `enqueue()` で直列化している。ポップアップの「適用」も同じ列に並べる。

### 最大化・フルスクリーンは先に normal に戻す

その状態のまま `left/top/width/height` は指定できない。`state: "normal"` にしてから、state が normal になるまで
最大 2 秒待ち、フルスクリーンからだった場合は macOS のアニメーションのぶん 400ms 足してから位置とサイズを当てる。

### 「適用」はポップアップでなく background で行う

ウィンドウが動くとポップアップは閉じるので、処理はメッセージ(`apply`)で background に渡す。

### 「上書き」は取り消せる

「適用」と隣り合っていて押し間違えやすく、上書きすると前の値が残らないので、押したあと一覧の下に「元に戻す」を 8 秒出す。
上書き前の位置とサイズはポップアップの中だけで持つ(ポップアップを閉じたら取り消せない)。戻すのは位置とサイズだけで、
その間に変えた名前・URL は戻さない。ポップアップは小さく、下に重ねると「登録」が隠れるので、重ねずに一覧の下へ差し込む。
色は版の `--accent` に依らないグレーの帯にしている(どの版の色でも浮かないように)。

### タブが入っているウィンドウごと動かす

当てる対象はタブでなくウィンドウなので、ほかのタブと同じウィンドウで開くと、ウィンドウ全体が設定のサイズになる。

### 権限は `tabs` と `storage` だけ

`webNavigation` にすると `host_permissions` が要る。`tabs` があれば `tab.url` と `changeInfo.url` を読める。
`chrome.windows` に権限は要らない。

## URL パターンの仕様(`core/rules.js`)

- 前方一致。ただしパターンの続きが `/` `?` `#` か末尾のときだけ当たる(`…/live` が `…/livestream` に当たらないように)。
  パターンが `/ ? # & = *` で終わるなら、続きは何でもよい
- `*` は任意の文字列。`*` だけ(全ページ)は受け付けない。行頭 `#` はコメントとして捨てる
- スキームを省くと `https?://` を補う。大文字小文字は区別しない。http(s) 以外のページには当てない
- ポップアップの紐づけ欄の初期値(`suggestPattern`)はハッシュを落とし、付け足しのクエリ(`?authuser=1` など)も落とす。
  ただしトップと `/watch` `/search` `/results` のように、クエリが本体のパスでは残す

## 優先度(並び順)

- 当たった候補のうち **`presets` 配列で前にある(= 設定画面で上にある)方**を `pick` で選ぶ。長いパターンを優先する規則は無い
- 同じ設定に URL と flavor の判定の両方で当たったら、表示は URL
- 新しく登録した設定は末尾(いちばん低い優先度)に入る

### 並べ替えの UI(`core/options.js`)

- HTML5 の drag and drop。カードを常に `draggable` にすると入力欄の文字を選べなくなるので、
  **つまみ(`.grip`)を `pointerdown` した間だけ `draggable = true`** にする
- `dragover` でポインタより下にある最初のカード(中心線で判定)の前へ DOM を直接動かして行き先を見せ、
  `dragend` で DOM の並びを読んで保存する
- `storage.onChanged` の描き直し判定(`shape`)に id の並びと URL の数(と flavor の `shape`)が入っているので、別タブで並べ替えても反映される。
  自分の保存は先に `presets` を更新してあるので描き直さない(入力中の欄を壊さない)

## エクスポート・インポート

Bookmark Set Opener と同じ作り(設定画面の右上にボタン、その下にエクスポート先)。

- 形式は `exportData` / `importData`: `{ format: <flavor.format>, version: 1, enabled, ...flavor の設定, presets: [...] }`
- 形式名(flavor の `format`)が違うファイルは読み込まない。取り込み側とは互いのファイルを読まない
- **インポートは置き換え**(Bookmark Set Opener は id で足し合わせる)。並び順が優先度なので、足し合わせると並びが崩れる。
  位置とサイズが数値でない設定があれば全体を拒否する。名前・URL は設定画面と同じ正規化をかけ、幅と高さは下限に寄せ、重複した id は振り直す
- エクスポート先: `showDirectoryPicker` でフォルダを選び、そのハンドルとファイル名を IndexedDB(拡張機能のオリジン)に覚える。
  使えないブラウザ(Brave。テスト用の Brave Nightly も)ではダウンロードになる
