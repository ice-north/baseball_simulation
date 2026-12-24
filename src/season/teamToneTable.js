// 名簿の球団の色（`teamTone.js` の12組の番号。12進の1字）。球団の番号順。名前を変えても色が変わらないように、番号で持つ
const UNI =
  '0642910791b363b91b604854a91ba54282821204b116b2406783b7ba1244ba49a2540634bb0ab928b91a00b8b92369985672' +
  '939207383aa468261aa40000000a000103454b22237227b23b7b2006243a2235b34783000b368a6217b10012300a1a604045' +
  '9510025a5251012700548a8729b38497090163638121a1a151b5015436';
const CORP =
  '8258b838a6508a8699686692a408a59452a54941b118bbb62b180a25383406069b45680b0136679370964ab636b97b84b360' +
  'b45a4649b97a82262152624855931a047a5a60249a77b490560b8470247ba172b6845746b7363915723834881b20a1321366' +
  '7022977069303b2bb66a5b590520b9b2277a6554290590a9572a21856583082792653077761273354477385845607734509a';
const TEAM = {
  il_shikoku_1: '6',
  il_shikoku_2: '3',
  il_shikoku_3: '2',
  il_shikoku_4: '5',
  il_bc_1: '1',
  il_bc_2: 'b',
  il_bc_3: 'b',
  il_bc_4: '2',
  il_bc_5: '3',
  il_bc_6: '5',
  il_bc_7: '7',
  il_bc_8: 'b',
  il_kyushu_1: 'b',
  il_kyushu_2: '1',
  il_kyushu_3: '7',
  il_kyushu_4: '5',
  il_hokkaido_1: '7',
  il_hokkaido_2: '1',
  il_hokkaido_3: '6',
  il_hokkaido_4: 'b',
  il_kansai_1: 'b',
  il_kansai_2: '0',
  il_kansai_3: '8',
  il_kansai_4: '6',
  il_kansai_5: '3',
  il_kansai_6: 'b',
};

/** 名簿の鍵（`nameBook.js`）→ 色の番号。無ければ -1 */
export function toneIndexOf(key) {
  const [kind, id] = key.split('.');
  const c = kind === 'uni' ? UNI[id - 1] : kind === 'corp' ? CORP[id - 1] : TEAM[id];
  return c === undefined ? -1 : parseInt(c, 12);
}
