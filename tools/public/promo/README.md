# 紹介動画（SNS 用。約33秒）

横長（1920×1080。X・YouTube）と縦長（1080×1920。ショート・リール・TikTok）を、同じ道具で作る。動画のファイルは置かない（作り直せる）。
前の半分はゲームのオープニングの絵（`openingScene.js`）、後ろは公開版の本物の画面、音は計算で作ったもの（借りた素材は無い）。

```sh
W=<作業用のフォルダ>
node tools/public/promo/record.mjs <公開用の置き場。ビルド済み> $W   # ゲーム画面を撮る
node tools/public/promo/render.mjs $W $W/yoko 1920x1080             # 縦長は $W/tate 1080x1920
python3 tools/public/promo/sound.py $W/yoko/marks.json $W/a.wav     # numpy が要る。ドラムとベースだけ
ffmpeg -framerate 30 -i $W/yoko/%05d.jpg -i $W/a.wav -c:v libx264 -crf 17 -pix_fmt yuv420p \
  -vf scale=in_range=pc:out_range=tv:out_color_matrix=bt709 -c:a aac -b:a 192k -shortest -movflags +faststart yoko.mp4
```

オープニングを使わない版（約28秒）は、`render.mjs` の最後に `--play` を付ける（音もその `marks.json` から作る）。

言葉・章の順・長さ・寄る場所は `scene.js` の `CHAPTERS`。1枚だけ見るときは `render.mjs … 1920x1080 12.8,20.9`（秒）。
