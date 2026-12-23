/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // src/index.css の :root トークンを Tailwind のユーティリティとして生やす。
      // 従来トークンは CSS 変数として定義だけされていて、実使用は 1〜2 箇所しか
      // 無かった（対して素の bg-gray-800/900 が 392 箇所）。
      // `bg-surface-2` / `text-accent` のように普通のクラスで書けるようにして、
      // トークンを使うのが自然な状態にする。
      //
      // ⚠ **色を増やす場所ではない**。ここに足すのはアクセントとサーフェスだけ。
      //    ランク色・チーム色・結果の意味色は素の Tailwind 色のままにする。
      colors: {
        accent: {
          DEFAULT: 'var(--accent)',
          strong: 'var(--accent-strong)',
          soft: 'var(--accent-soft)',
        },
        surface: {
          0: 'var(--surface-0)',
          1: 'var(--surface-1)',
          2: 'var(--surface-2)',
        },
        // ⚠ **gray スケールごと持ち上げてある**（Football Manager のような
        //    「明るめのグレー寄りの青」に寄せるため）。surface-* だけを明るくすると、
        //    素の `bg-gray-800`(105箇所) が `bg-surface-2`(192箇所) より暗いまま残り、
        //    同じ「カード」が2種類の色で出る。**gray-900/800 は surface-0/2 と同値**に
        //    してあるので、どちらで書いても揃う。
        //    ⚠ これは色を増やしているのではなく、既存スケールの再定義。
        // ⚠ **地色を明るくしたらアクセント色も一緒に上げること**。
        //    元の palette は red-400 が カード上で 4.42:1 と**既に AA の限界**にあり、
        //    地色を上げた瞬間に purple/blue/red/pink-400 が 3.3〜3.6 まで落ちた。
        //    ここも gray と同じく **既存スケールの再定義**で、*-400 に Tailwind の
        //    *-300 相当を割り当てている（564箇所を書き換えずに済む）。
        //    ⚠ 色を増やしているのではない。ランク色・意味色の語彙は変わっていない。
        //    実測（カード #324d6c 上）: purple 4.92 / blue 4.77 / red 4.62 /
        //    pink 4.83 / orange 5.12 — いずれも AA(4.5) を確保。
        // ⚠ **明るい地色の上に直に載る文字だけ**が使うトークン（text-ink / text-ink-sub /
        //    text-ink-accent / text-ink-warn）。カードの上の文字は従来どおり gray-100〜400
        //    （明るい側）のまま。2つの文脈が同居するので、どちらに載るかを見て選ぶこと。
        //    どの役（本文・補足・見出し・強調・警告）にどれを使うかは src/index.css の
        //    「文字色の決まり」の表が正本。
        ink: {
          DEFAULT: 'var(--ink)',
          sub: 'var(--ink-sub)',
          accent: 'var(--ink-accent)',
          warn: 'var(--ink-warn)',
        },
        purple: { 400: '#d8b4fe' },
        // ⚠ 好不調の5段（`condition.js` の `CONDITION_COLORS`）の一番冷たい段が
        //    ここを使う。素の indigo-400(#818cf8) はカード上で AA を割る。
        indigo: { 400: '#a5b4fc' },
        blue:   { 400: '#91c4fd' },
        red:    { 400: '#fca6a6' },
        pink:   { 400: '#f9a9d5' },
        orange: { 400: '#fdb972' },
        // ⚠ **明るくするときは文字側も一緒に上げること**。サーフェスだけ上げると
        //    gray-400 が 3.54:1 まで落ちる。下の値はカード色 #324d6c の上で
        //    逆算してある。
        // ⚠ **AA(4.5) を課すのは gray-300 まで**。gray-400 は方針上
        //    「意図的に読ませない」段（補足・無効テキスト）なので、AA より
        //    **300 との明度差を保つこと**を優先する。両方に AA を課すと
        //    300 と 400 が同じ色に潰れて階層が消える（実測で差 -0.2pt になった）。
        gray: {
          50:  '#f7f9fb',
          100: '#eaeef4',
          200: '#d6dde6',
          300: 'rgb(var(--gray-300, 189 198 214) / <alpha-value>)',   // カード上で 5.06:1（AA 4.5 を確保）
          400: 'rgb(var(--gray-400, 167 179 200) / <alpha-value>)',   // カード上で 4.11:1（意図的に読ませない段）
          500: '#8a99b3',   // 枠線・装飾用
          600: 'rgb(var(--gray-600, 88 112 149) / <alpha-value>)',
          700: 'rgb(var(--gray-700, 65 96 138) / <alpha-value>)',
          800: 'rgb(var(--gray-800, 50 77 108) / <alpha-value>)',   // = surface-2（カード）。一人用は soloShell.css が夜の紺に差し替える
          900: 'rgb(var(--gray-900, 35 44 53) / <alpha-value>)',   // = surface-0（地色）
          950: '#191f26',
        },
      },
    },
  },
  plugins: [],
}
