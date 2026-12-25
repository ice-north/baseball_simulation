import { useRef, useState } from 'react';
import { ScreenShell, ScreenHeader, ScreenTabs } from './GameUIComponents.jsx';
import BookStage from './motion/BookStage.jsx';
import { StartSection, ScheduleSection, LineupSection, ManageSection, RecruitSection, DraftDaySection, EditSection } from './manual/PlaySections.jsx';
import { BattingSection, PhysicalSection, FieldingSection, PitchingSection } from './manual/AbilitySections.jsx';
import { ConditionSection } from './manual/ConditionSection.jsx';
import { FatigueSection } from './manual/FatigueSection.jsx';
import { FitnessSection } from './manual/FitnessSection.jsx';
import { PitchRolesSection, PitchSubstitutionSection } from './manual/PitcherUsageSections.jsx';
import { PitchCallingSection } from './manual/PitchCallingSection.jsx';
import { BatterReadSection } from './manual/BatterReadSection.jsx';
import { BallTypesSection } from './manual/BallTypesSection.jsx';
import { BattedBallSection } from './manual/BattedBallSection.jsx';
import { TraitsSection } from './manual/TraitsSection.jsx';
import { CampMainSection, CampSubSection, CampGrowthSection, CampDispatchSection } from './manual/CampSections.jsx';
import { GrowthSection } from './manual/GrowthSection.jsx';
import { CareerSection } from './manual/CareerSection.jsx';
import { GameflowSection, RankSection } from './manual/GameflowSection.jsx';

// 見出しの帯のタブ → 左の項目 → 本文の部品。本文は src/components/manual/ に場面ごとに分けてある
const CHAPTERS = [
  { id: 'play', label: '遊び方', pages: [
    ['はじめかた', StartSection],
    ['1年の流れ', GameflowSection],
    ['日程の進めかた', ScheduleSection],
    ['編成と試合の前', LineupSection],
    ['試合の采配', ManageSection],
    ['選手を集める', RecruitSection],
    ['ドラフト会議', DraftDaySection],
    ['エディット', EditSection],
  ] },
  { id: 'player', label: '選手', pages: [
    ['打撃の能力', BattingSection],
    ['体の能力', PhysicalSection],
    ['守備の能力', FieldingSection],
    ['投手の能力', PitchingSection],
    ['守備位置の適性', FitnessSection],
    ['選手の特性', TraitsSection],
    ['調子', ConditionSection],
    ['体力と疲労', FatigueSection],
  ] },
  { id: 'game', label: '試合', pages: [
    ['投手の役割', PitchRolesSection],
    ['投手の代えどき', PitchSubstitutionSection],
    ['配球とコース', PitchCallingSection],
    ['打者の読み', BatterReadSection],
    ['球種と持ち球', BallTypesSection],
    ['打球と守備', BattedBallSection],
  ] },
  { id: 'growth', label: '育成', pages: [
    ['メイン練習', CampMainSection],
    ['サブ練習', CampSubSection],
    ['伸び方と覚醒', CampGrowthSection],
    ['派遣', CampDispatchSection],
    ['年ごとの成長', GrowthSection],
  ] },
  { id: 'world', label: '球界', pages: [
    ['ランクと評価', RankSection],
    ['進路とドラフト', CareerSection],
  ] },
];

const ManualScreen = ({ onBack }) => {
  const [chapterId, setChapterId] = useState(CHAPTERS[0].id);
  const [page, setPage] = useState(0);
  const body = useRef(null);
  const { pages } = CHAPTERS.find((c) => c.id === chapterId);
  const [title, Section] = pages[page];
  const open = (chapter, index) => {
    setChapterId(chapter);
    setPage(index);
    window.scrollTo(0, 0);
    // 読み上げとキー操作: 開いたページの頭から続けられるようにする
    requestAnimationFrame(() => body.current?.focus({ preventScroll: true }));
  };
  const step = (index, label) => pages[index] && (
    <button type="button" className={index < page ? 'is-prev' : 'is-next'} onClick={() => open(chapterId, index)}><small>{label}</small>{pages[index][0]}</button>
  );

  return (
    <ScreenShell width="wide">
      <ScreenHeader
        title="マニュアル"
        tabs={<ScreenTabs label="マニュアルの章" items={CHAPTERS} value={chapterId} onChange={(id) => open(id, 0)} />}
        right={<button type="button" onClick={onBack} className="btn-secondary px-4 py-2">戻る</button>}
      />
      <BookStage className="manual">
        <nav aria-label="マニュアルの項目">
          {pages.map(([label], i) => (
            <button key={label} type="button" onClick={() => open(chapterId, i)} aria-current={i === page ? 'page' : undefined}><span>{label}</span></button>
          ))}
        </nav>
        {/* 項目を替えるたびに板が開き直す（key） */}
        <article key={title} ref={body} tabIndex={-1} data-manual-body className="bg-surface-2">
          <h2><span>{title}</span></h2>
          <div className="manual-text"><Section /></div>
          <footer>{step(page - 1, '前の項目')}{step(page + 1, '次の項目')}</footer>
        </article>
      </BookStage>
    </ScreenShell>
  );
};

export default ManualScreen;
