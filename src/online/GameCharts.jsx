import React, { useState } from 'react';
import { TeamMark } from './look/Art.jsx';
import { teamShort } from './gameText.js';
import { fenceOf, at, BASES } from './look/motionField.js';
import {
  plateGrid,
  hasPlateGrid,
  battedBalls,
  ballsOf,
  placeOf,
  SPRAY_REACH,
} from './gameCharts.js';
import { SPRAY_DIRS, SPRAY_DIR_EDGES, SPRAY_DEPTH_KEYS, hitRateBand } from './sprayZones.js';
import { CONDITION_FACE_COLORS } from './look/art.js';

// ============================================================
// 試合結果の図（先方 Issue #23）。中身の計算は `gameCharts.js`。
//   - `PlateGridTable` … 打者ごとに打席の順のマス目（安打は赤・四死球は青・アウトは灰）
//   - `SprayChart`     … 球場の上に打球を点で落とす（球場は `SprayField`。選手の打球方向 `SprayZoneChart` と同じ）
// ⚠ 一人用には出さない（オンラインの試合成績の小窓だけ）。
// ============================================================

/** 球団の切り替え（球団マーク＋短い名前の2つ）。`all` を足すと「両チーム」 */
function TeamSegments({ game, value, onChange, label, all = false }) {
  const teams = [game.away, game.home];
  return (
    <div className="online-segments" role="group" aria-label={label}>
      {all && (
        <button aria-pressed={value === 'all'} onClick={() => onChange('all')}>
          両チーム
        </button>
      )}
      {teams.map((name) => (
        <button key={name} aria-pressed={value === name} aria-label={name} title={name} onClick={() => onChange(name)}>
          <TeamMark team={name} size={16} />
          {teamShort(name)}
        </button>
      ))}
    </div>
  );
}

/** 打席ごとの結果のマス目 */
export function PlateGridTable({ game, ownTeam }) {
  const [team, setTeam] = useState(() => ([game.home, game.away].includes(ownTeam) ? ownTeam : game.away));
  if (!hasPlateGrid(game))
    return (
      <section className="online-chart" aria-label="打席ごとの結果">
        <h3>打席ごとの結果</h3>
        <p className="online-muted">この試合には打席の記録がありません。</p>
      </section>
    );
  const rows = plateGrid(game)[team] || [];
  const width = Math.max(4, ...rows.map((r) => r.cells.length));
  return (
    <section className="online-chart" aria-label="打席ごとの結果">
      <div className="online-chart-head">
        <h3>打席ごとの結果</h3>
        <TeamSegments game={game} value={team} onChange={setTeam} label="打席ごとの結果の球団" />
      </div>
      <div className="online-plate-grid-scroll">
        <table className="online-plate-grid">
          <thead>
            <tr>
              <th scope="col">打者</th>
              {Array.from({ length: width }, (_, i) => (
                <th key={i} scope="col">
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.index}>
                <th scope="row" title={row.name}>
                  {row.name}
                </th>
                {Array.from({ length: width }, (_, i) => {
                  const cell = row.cells[i];
                  return cell ? (
                    <td
                      key={i}
                      data-tone={cell.tone}
                      data-runs={cell.runs > 0 || undefined}
                      title={`${cell.inning}回 ${cell.label}${cell.runs ? `（${cell.runs}点）` : ''}`}
                      aria-label={`${i + 1}打席目 ${cell.inning}回 ${cell.label}`}
                    >
                      {cell.text}
                    </td>
                  ) : (
                    <td key={i} className="is-empty" />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="online-chart-legend">
        <i data-tone="hit" />安打　<i data-tone="walk" />四死球　<i data-tone="out" />アウト　<i data-tone="error" />失策　（枠が太い＝点が入った打席）
      </p>
    </section>
  );
}

// 図の座標: 本塁が下の中央。1メートル＝1、y は上が外野（画面は下が正なので反す）
const X0 = -SPRAY_REACH;
const W = SPRAY_REACH * 2;
const Y_TOP = -SPRAY_REACH;
const H = SPRAY_REACH + 10;
const pt = ([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`;
const FENCE = Array.from({ length: 91 }, (_, i) => pt(at(i - 45, fenceOf(i - 45)))).join(' ');

/** 球場（芝・ファウルライン・フェンス・内野）。試合の打球図と選手の打球方向の図で同じものを描く */
function SprayField({ children }) {
  return (
    <>
      <polygon points={`0,0 ${FENCE}`} className="online-spray-grass" />
      {children}
      <polyline points={`0,0 ${pt(at(-45, fenceOf(-45)))}`} className="online-spray-line" />
      <polyline points={`0,0 ${pt(at(45, fenceOf(45)))}`} className="online-spray-line" />
      <polyline points={FENCE} className="online-spray-fence" />
      <polygon points={BASES.map(pt).join(' ')} className="online-spray-diamond" />
    </>
  );
}

// 選手の打球方向の図の区画の深さ（メートル）: 内野は 40m まで（`sprayZones.js` の野手が分からないときと同じ）、
// 外野はフェンスまで、柵越えはフェンスの外 12m の帯（図の外へ出ない）
const ZONE_INFIELD = 40;
const ZONE_OVER = 12;
const zoneRadius = (depth, dir, outer) => {
  if (depth === 'i') return outer ? ZONE_INFIELD : 0;
  if (depth === 'o') return outer ? fenceOf(dir) : ZONE_INFIELD;
  return outer ? Math.min(SPRAY_REACH, fenceOf(dir) + ZONE_OVER) : fenceOf(dir);
};
/** 区画の形（向きの2辺の間を1度ずつ。内側の弧は逆に回る） */
function zonePoints(dir, depth) {
  const from = SPRAY_DIR_EDGES[dir],
    to = SPRAY_DIR_EDGES[dir + 1];
  const outer = [],
    inner = [];
  for (let d = from; d <= to; d++) {
    outer.push(pt(at(d, zoneRadius(depth, d, true))));
    inner.unshift(pt(at(d, zoneRadius(depth, d, false))));
  }
  return [...outer, ...inner].join(' ');
}
const ZONE_SHAPES = Object.fromEntries(
  SPRAY_DIRS.flatMap((_, dir) => SPRAY_DEPTH_KEYS.map((depth) => [`${dir}${depth}`, zonePoints(dir, depth)])),
);

/**
 * 選手の打球方向（先方 Issue #31）。扇形を向き5つ×深さ3つの15区画に分け、打球が多いほど濃く、
 * 色は安打の割合（`CONDITION_FACE_COLORS` の寒色→暖色。赤いほど安打になりやすい）。
 * 区画を押す（マウスを乗せる）と「左中間・外野: 18球 7安打（.389）」。
 * @param view `sprayZones.js` の `sprayView` の形
 */
export function SprayZoneChart({ view, label = '打球方向' }) {
  const [picked, setPicked] = useState(null);
  const shown = view.zones.find((z) => z.key === picked);
  return (
    <figure className="online-spray online-spray-zones" aria-label={label}>
      <svg viewBox={`${X0} ${Y_TOP} ${W} ${H}`} role="img" aria-label={`${label}（${view.total}球）`}>
        <SprayField>
          {view.zones.map((z) => (
            <polygon
              key={z.key}
              points={ZONE_SHAPES[z.key]}
              className="online-spray-zone"
              data-zone={z.key}
              data-picked={picked === z.key || undefined}
              style={
                z.balls
                  ? { fill: CONDITION_FACE_COLORS[hitRateBand(z.rate)], fillOpacity: 0.2 + 0.7 * z.share }
                  : undefined
              }
              // ⚠ 押したら出すだけ（切り替えない）。タップは乗せた印の後に押した印が来るので、切り替えると消える
              onClick={() => setPicked(z.key)}
              onMouseEnter={() => setPicked(z.key)}
            >
              <title>{z.text}</title>
            </polygon>
          ))}
        </SprayField>
      </svg>
      <figcaption>{shown ? shown.text : '区画を押すと打球の数と安打が出ます。'}</figcaption>
      <p className="online-chart-legend">
        安打の割合{' '}
        {/* ⚠ 間の空白は札の外に置く（札は折り返さないので、中に置くと 320px で行が折れずにはみ出す） */}
        {HIT_RATE_BANDS.map((text, i) => (
          <React.Fragment key={text}>
            <span>
              <i style={{ background: CONDITION_FACE_COLORS[i] }} />
              {text}
            </span>{' '}
          </React.Fragment>
        ))}
        （濃いほど打球が多い）
      </p>
    </figure>
  );
}
const HIT_RATE_BANDS = ['.150未満', '.250未満', '.350未満', '.500未満', '.500以上'];

/**
 * 球場の図の上の打球。安打＝色付き・アウト＝白抜き・本塁打＝星（フェンスの外）
 * @param balls `gameCharts.js` の `battedBalls` の形
 * @param colorOf 打球 → 色（球団ごとの色分けのとき）。無ければ安打は赤
 */
export function SprayChart({ balls, colorOf, label = '打球図' }) {
  const [picked, setPicked] = useState(null);
  const shown = picked != null && balls[picked] ? balls[picked] : null;
  return (
    <figure className="online-spray" aria-label={label}>
      <svg viewBox={`${X0} ${Y_TOP} ${W} ${H}`} role="img" aria-label={`${label}（${balls.length}球）`}>
        <SprayField />
        {balls.map((ball, i) => {
          const [x, y] = placeOf(ball);
          const color = colorOf ? colorOf(ball) : undefined;
          return (
            <g
              key={i}
              className="online-spray-ball"
              data-kind={ball.kind}
              data-picked={picked === i || undefined}
              transform={`translate(${x.toFixed(1)} ${(-y).toFixed(1)})`}
              onClick={() => setPicked(picked === i ? null : i)}
            >
              <title>{`${ball.inning}回${ball.half === 'b' ? '裏' : '表'} ${ball.name} ${ball.text}（${Math.round(ball.dist)}m）`}</title>
              {ball.kind === 'homer' ? (
                <path d="M0,-5.5 L1.6,-1.8 L5.5,-1.7 L2.5,0.8 L3.6,4.7 L0,2.5 L-3.6,4.7 L-2.5,0.8 L-5.5,-1.7 L-1.6,-1.8Z" style={color ? { fill: color } : undefined} />
              ) : (
                <circle r="3.6" style={color && ball.kind === 'hit' ? { fill: color, stroke: color } : undefined} />
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        {shown
          ? `${shown.inning}回${shown.half === 'b' ? '裏' : '表'} ${shown.name} ${shown.text}（${Math.round(shown.dist)}m）`
          : '点を押すと打者と結果が出ます。'}
      </figcaption>
      <p className="online-chart-legend">
        <i data-kind="hit" />安打　<i data-kind="out" />アウト　<i data-kind="error" />失策　<i data-kind="homer" />本塁打（外野の外）
      </p>
    </figure>
  );
}

/** この試合の打球図（球団の絞り込み付き） */
export function GameSpray({ game }) {
  const [team, setTeam] = useState('all');
  const balls = battedBalls(game);
  if (!balls.length)
    return (
      <section className="online-chart" aria-label="この試合の打球図">
        <h3>この試合の打球図</h3>
        <p className="online-muted">この試合には打球の記録がありません。</p>
      </section>
    );
  const shown = ballsOf(balls, team);
  return (
    <section className="online-chart" aria-label="この試合の打球図">
      <div className="online-chart-head">
        <h3>この試合の打球図</h3>
        <TeamSegments game={game} value={team} onChange={setTeam} label="打球図の球団" all />
      </div>
      <SprayChart key={team} balls={shown} label="この試合の打球図" />
    </section>
  );
}

/**
 * 試合成績の下に出す2つの図。
 * ⚠ **押して開く**（場面別の成績と同じ）。試合成績の小窓は「打撃成績を全員出しても縦に送らずに収まる」
 *    ように作ってあり（`online-label-ui-check`・`online-mobile-gameplay-ui-check`）、マス目と打球図を
 *    いつも出すと 320px で縦に送るようになった。記録の無い古い試合では、ボタンごと出さない
 */
export default function GameCharts({ game, ownTeam }) {
  const [open, setOpen] = useState(false);
  if (!hasPlateGrid(game) && !battedBalls(game).length) return null;
  return (
    <>
      <div className="online-actions">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? '打席ごとの結果・打球図を閉じる' : '打席ごとの結果・打球図を見る'}
        </button>
      </div>
      {open && (
        <>
          <PlateGridTable game={game} ownTeam={ownTeam} />
          <GameSpray game={game} />
        </>
      )}
    </>
  );
}
