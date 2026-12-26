import React from 'react';
import { ArtSvg } from '../../online/look/Art.jsx';
import { soloLook } from '../../names/teamLogos.js';
import { clubHasFlag } from '../../names/nameBook.js';
import { useCrest } from './TeamCrest.jsx';

const FLAG_BOX = [-43, -12, 186, 124]; // ロゴの箱（108四方）を、縦横2:3の旗の真ん中に置く

/** プロの12球団の旗。エディットの「ロゴ」で替えていればそのロゴ、無ければ `public/flag` の旗（名前を替えた球団は、おまかせのロゴ）。`team` は `npbRow` の1行 */
export default function ClubFlag({ team, alt = '', className = '', style }) {
  const crest = useCrest(team.name, '100%');
  const own = !!crest?.art && !crest.auto; // 部品で作ったロゴには、旗の帯を付けない
  if (crest?.art || (!crest && !clubHasFlag(team.flag))) { // 絵の形が届くまでは、地の色だけ
    const { c1, c3 } = soloLook(team.name);
    return (
      <span className={`club-flag ${className}`} style={{ ...style, background: own ? c1 : `linear-gradient(104deg, ${c3} 17%, ${c1} 17.6%)` }} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        {crest && <ArtSvg art={{ ...crest.art, box: FLAG_BOX }} fill />}
      </span>
    );
  }
  return <img src={crest?.image || `/flag/${team.flag}.png`} alt={alt} className={className} style={style} />;
}
