import React, { useMemo, useSyncExternalStore } from 'react';
import { ArtSvg, useLogoIcons } from '../../online/look/Art.jsx';
import { logoArt, logoLayersFor, logoNeedsIcons } from '../../online/look/logoArt.js';
import './teamNames.css';
import { allLogos, logoOf, onLogos } from '../../names/teamLogos.js';

/** 描くもの `{ image }` か `{ art, auto }`。付けていない球団（と、絵の形・画像が届くまで）は null */
export function useCrest(name, size) {
  const all = useSyncExternalStore(onLogos, allLogos, allLogos);
  const logo = useMemo(() => (all ? logoOf(name) : null), [all, name]);
  const layers = logo?.layers ? logoLayersFor(logo, typeof size === 'number' ? size : 100) : null;
  const icons = useLogoIcons(!!layers && logoNeedsIcons(layers));
  const art = useMemo(() => (layers && (icons || !logoNeedsIcons(layers)) ? logoArt(layers, logo.colors, icons) : null), [layers, logo, icons]);
  return logo?.image ? { image: logo.image } : art ? { art, auto: !!logo.auto } : null;
}

/** 球団のロゴ。付けていない球団は `children`（頭文字など。無ければ何も出さない） */
export default function TeamCrest({ name, size = '100%', className = '', children = null }) {
  const crest = useCrest(name, size);
  if (!crest) return children;
  return crest.image ? <img src={crest.image} alt="" width={size} height={size} className={`solo-crest ${className}`} />
    : <ArtSvg art={crest.art} size={size} className={`solo-crest ${className}`} />;
}
