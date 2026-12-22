// 並びが変わった行を、前の場所から今の場所へ滑らせる（一人用）。並べ替え・打順と投手起用の入れ替え・元に戻す、など。
// 画面ごとに付けて回らず、押す直前の行の場所を覚えておき、描き直した後に動いた行だけを滑らせる。
//
// - 行の見分けは、描き直しても同じ要素が残る表（key が選手の id）ならそのままでよい。
//   key に並びの番号が入っていて要素が作り直される表は、行に `data-flip`（選手の id など）を付ける。
//   `data-flip` は行のほか、行の中で動くもの（守備位置の札）にも付けられる
// - 場所は表の左上から測る（上に帯が出て表ごと下がっただけのときに、全部の行が動いて見えないように）
//
// 守備図（SVG）は別に見る: 選手の名前と守備範囲の円（`data-field`・`data-x`・`data-y`。図の中の座標）が、守備位置を入れ替えると
// 前の位置から飛んでくる
import { movedRows } from './rowFlipPlan.js';

const TARGET = 'tbody tr, [data-flip]';
const MAX_ROWS = 600; // これより多い表は測らない（押すたびに重くなる）

function snapshot() {
  const els = document.querySelectorAll(TARGET);
  if (els.length === 0 || els.length > MAX_ROWS) return null;
  const roots = new Map();
  const rows = [];
  for (const el of els) {
    const root = el.closest('table') || el.parentElement;
    if (!roots.has(root)) roots.set(root, root.getBoundingClientRect().top);
    const r = el.getBoundingClientRect();
    if (r.height === 0) continue;
    rows.push({ el, key: el.dataset.flip ?? el, y: r.top - roots.get(root), screenY: r.top, isRow: el.tagName === 'TR',
      row: el.tagName === 'TR' ? null : el.closest('tr'), body: el.closest('.online-lineup-bench') ? null : el.closest('tbody') });
  }
  return rows;
}

function play(before) {
  const after = snapshot();
  if (!after) return;
  // 前から居た行は「表に入る」動きをやり直さない（並べ替えで行を差し込み直すと、ブラウザが最初から流し直して点滅する）
  const known = new Set(before.map((r) => r.el));
  for (const a of document.getAnimations()) {
    if (a.animationName === 'fx-rise' && a.effect?.target?.tagName === 'TR' && known.has(a.effect.target)) a.cancel();
  }
  const moved = movedRows(before, after, window.innerHeight);
  // 表の中で1つか2つだけ（入れ替えた2行・守備位置の札）が動いたときは、どれが動いたか分かるように縁を光らせる。
  // 控えの欄は、選ぶだけでも候補の順に並び直るので光らせない
  const inBody = new Map();
  for (const m of moved) if (m.body && m.isRow) inBody.set(m.body, (inBody.get(m.body) || 0) + 1);
  for (const { el, dy, isRow, body } of moved) {
    const swap = isRow ? inBody.get(body) <= 2 : !!body && !inBody.has(body);
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: isRow ? 360 : 300, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' });
    if (swap) el.animate([{ boxShadow: 'inset 0 0 0 3px #facc15' }, { boxShadow: 'inset 0 0 0 3px rgba(250, 204, 21, 0)' }], { duration: 900, easing: 'ease-in' });
  }
}

// 守備図の中の選手の場所（図の座標）
function fieldSpots() {
  const spots = new Map();
  for (const el of document.querySelectorAll('[data-field]')) spots.set(el.dataset.field, [Number(el.dataset.x), Number(el.dataset.y)]);
  return spots;
}
function playField(before) {
  for (const el of document.querySelectorAll('[data-field]')) {
    const from = before.get(el.dataset.field);
    if (!from) continue;
    const dx = from[0] - Number(el.dataset.x);
    const dy = from[1] - Number(el.dataset.y);
    if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(0.3, 0.9, 0.2, 1)' });
  }
}

export function installRowFlip() {
  if (!document.body.animate) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const arm = (e) => {
    if (!e.isTrusted || still.matches) return;
    const before = snapshot();
    const spots = fieldSpots();
    // React は押した操作の描き直しを、次の描画の前に済ませる
    if (before?.length || spots.size) requestAnimationFrame(() => {
      if (before?.length) play(before);
      if (spots.size) playField(spots);
    });
  };
  for (const type of ['click', 'drop', 'change']) document.addEventListener(type, arm, true);
}
