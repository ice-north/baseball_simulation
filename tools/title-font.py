#!/usr/bin/env python3
"""タイトルとオープニング・紹介文に出る字だけの小さい字のファイルを作る（public/fonts/title-head.woff2）。
もとは public/fonts/opening-head.woff2（M PLUS 1p Black。約355KB）。タイトルを先に出すため、そこで使う字だけにする。
  pip install fonttools brotli → python3 tools/title-font.py
タイトル・オープニングの文を変えたら作り直す。入れた字は tools/title-font.txt（足りないと solo-title-check が落ちる）。"""
import pathlib, re, subprocess
root = pathlib.Path(__file__).resolve().parent.parent
FILES = ["src/components/StartScreen.jsx", "src/components/opening/openingScene.js", "tools/public/about.html"]
text = "".join(chr(k) for k in range(32, 127))
for name in FILES:
    code = (root / name).read_text(encoding="utf8")
    code = re.sub(r"/\*[\s\S]*?\*/", "", code)
    code = re.sub(r"(?m)(^|\s)//.*$", "", code)
    text += "".join(c for c in code if ord(c) > 126)
glyphs = "".join(sorted(set(text)))
(root / "tools/title-font.txt").write_text(glyphs, encoding="utf8")
subprocess.run(["pyftsubset", str(root / "public/fonts/opening-head.woff2"), "--text-file=" + str(root / "tools/title-font.txt"), "--flavor=woff2",
                "--name-IDs=*", "--output-file=" + str(root / "public/fonts/title-head.woff2")], check=True)
print(len(glyphs), "字")
