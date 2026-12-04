# ✨ Gesture Plaza

セレンディピティモールにて手を振るとその残像にシャボン玉が舞い上がり、ピースをすると雷がおちる、ハートを両手で作るとハートがふわりと舞い上がります。

---

## 起動方法

```bash
python3 server.py
```
起動後、ブラウザで **localhost** を開き、右上の「カメラ開始」を押してください。その後外部カメラを接続するには右上のプルダウンから対象のカメラを選択してください。

---

## 1階と3階の冬の連動演出

片方の階で手を振ると、従来どおりシャボン玉が出ます。両階で手振りが重なると、
両画面に雪が降り、雪だるまが各画面に1体ずつ飛び出します。演出は5秒で消えます。
映像と音声はGoogle Meetで共有し、中継サーバーにはフロア番号と手振りの状態を送ります。

### ローカルで試す

1. プロジェクトのルートで `python3 server.py` を実行します。
2. 別のターミナルで `relay-server` に移動し、`npm ci` に続けて `npm start` を実行します。
3. [1階の画面](http://localhost:8000/?floor=1)と[3階の画面](http://localhost:8000/?floor=3)を開きます。
   メニューの接続状態を確認し、各画面でカメラを開始します。

### Renderで中継する

RenderでNodeのWeb Serviceを1インスタンス作成します。

| 項目 | 値 |
| --- | --- |
| Root Directory | `relay-server` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/` |
| 環境変数 `RELAY_TOKEN` | 両階で共有する十分に長いランダムな文字列 |

両方のPCで `python3 server.py` を実行します。次のURL例のホスト名とトークンを置き換え、
1階は `floor=1`、3階は `floor=3` で開きます。トークンを含むURLは実験担当者の間で共有してください。
`server.py` は起動時に両階のURLを表示します。環境変数 `RELAY_URL` を設定して起動すると、
表示するURLにRenderの接続先が入ります。共有トークンはブラウザで開くURLの末尾に追加します。

```text
http://localhost:8000/?floor=1&relay=wss://YOUR-SERVICE.onrender.com/sync#token=YOUR_TOKEN
http://localhost:8000/?floor=3&relay=wss://YOUR-SERVICE.onrender.com/sync#token=YOUR_TOKEN
```

[RenderのWebSocket設定](https://render.com/docs/websocket)
