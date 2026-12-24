import React from 'react';
import { ArtSvg } from '../../online/look/Art.jsx';
import { soloLook } from '../../names/teamLogos.js';
import { useCrest } from './TeamCrest.jsx';

const FLAG_BOX = [-43, -12, 186, 124]; // ロゴの箱（108四方）を、縦横2:3の旗の真ん中に置く

/** プロの12球団の旗。エディットの「ロゴ」で替えていればそのロゴ、無ければ `public/flag` の旗。`team` は `npbRow` の1行 */
export default function ClubFlag({ team, alt = '', className = '', style }) {
  const crest = useCrest(team.name, '100%');
  if (crest?.art) {
    return (
      <span className={`club-flag ${className}`} style={{ ...style, background: soloLook(team.name).c1 }} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        <ArtSvg art={{ ...crest.art, box: FLAG_BOX }} fill />
      </span>
    );
  }
  return <img src={crest?.image || `/flag/${team.flag}.png`} alt={alt} className={className} style={style} />;
}
