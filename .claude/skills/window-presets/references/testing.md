# テスト

動作を確かめるときに読む。

## 単体テスト

```sh
node --test test/
```

`core/rules.js` の判定とエクスポート・インポートを、この拡張の `flavor.js` と、テストの中で作った flavor で確かめる。

## E2E

`browser-testing` skill の手順(Playwright + Brave Nightly をバックグラウンドで起動)で、スクラッチパッドに書いて回す。
service worker から `chrome.storage.sync.set` で設定を入れ、ウィンドウの大きさは service worker の `chrome.windows.getAll` で読む。

確かめる項目: URL で当たる / 同じ設定の中の遷移では当て直さない / 当たらないページを挟むと当て直す /
ポップアップの名前・色・件数 / 設定画面のカードと URL の編集 / コンソールにエラーが出ない。
ポップアップと設定画面は `chrome-extension://<id>/core/popup.html` などを直接開く。

**core を変えたら取り込み側でも同じ E2E を流す**(ページのパスは `window-presets/core/…`)。
取り込み側だけで確かめる項目は、そのリポジトリの skill にある。

## ハマりどころ

- **起動して約3秒後に、テスト用ブラウザのウィンドウが外から最大化される。** 拡張とは無関係。開いてから 4 秒待ってから検証を始める
- **Brave はウィンドウの最小幅が 500px を超える**。テストの幅は 600 以上にする
- `background-browser.js` の `openPage(url, { width, height })` は `chrome-extension://` のページだと待ちがタイムアウトする。拡張のページはサイズ指定なしで開く
- macOS ではウィンドウの `top` がメニューバーの下(33 など)に寄せられる。`top` は比べない
