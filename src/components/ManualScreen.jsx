import React, { useState } from 'react';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
import BookStage from './motion/BookStage.jsx';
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
import { GameflowSection } from './manual/GameflowSection.jsx';

const CATEGORIES = [
  { id: 'batting', label: '打撃能力' },
  { id: 'physical', label: '身体能力' },
  { id: 'fielding', label: '守備能力' },
  { id: 'pitching', label: '投手能力' },
  { id: 'condition', label: 'コンディション' },
  { id: 'fatigue', label: '体力・スタミナ・疲労' },
  { id: 'fitness', label: '守備位置適性' },
  { id: 'pitchRoles', label: '投手起用ロール' },
  { id: 'pitchSubstitution', label: '降板ルール' },
  { id: 'pitchCalling', label: '配球とコース' },
  { id: 'batterRead', label: '打者の読みと振り方' },
  { id: 'ballTypes', label: '球種と持ち球' },
  { id: 'battedBall', label: '打球と守備' },
  { id: 'traits', label: '選手特性' },
  { id: 'campMain', label: 'キャンプ：メイン練習' },
  { id: 'campSub', label: 'キャンプ：サブ練習' },
  { id: 'campGrowth', label: 'キャンプ：成長システム' },
  { id: 'campDispatch', label: 'キャンプ：派遣' },
  { id: 'growth', label: '年次成長' },
  { id: 'career', label: '進路とドラフト' },
  { id: 'gameflow', label: 'ゲームフロー' },
];

// 項目 id → 本文の部品。本文は src/components/manual/ に場面ごとに分けてある
const SECTIONS = {
  batting: BattingSection,
  physical: PhysicalSection,
  fielding: FieldingSection,
  pitching: PitchingSection,
  condition: ConditionSection,
  fatigue: FatigueSection,
  fitness: FitnessSection,
  pitchRoles: PitchRolesSection,
  pitchSubstitution: PitchSubstitutionSection,
  pitchCalling: PitchCallingSection,
  batterRead: BatterReadSection,
  ballTypes: BallTypesSection,
  battedBall: BattedBallSection,
  traits: TraitsSection,
  campMain: CampMainSection,
  campSub: CampSubSection,
  campGrowth: CampGrowthSection,
  campDispatch: CampDispatchSection,
  growth: GrowthSection,
  career: CareerSection,
  gameflow: GameflowSection,
};

const ManualContent = ({ category }) => {
  const Section = SECTIONS[category];
  return Section ? <Section /> : null;
};

const ManualScreen = ({ onBack }) => {
  const [selectedCategory, setSelectedCategory] = useState('batting');

  return (
    <ScreenShell width="mid">
      <ScreenHeader title="マニュアル" sub="ゲーム辞典" right={<button onClick={onBack} className="btn-secondary px-4 py-2 rounded-lg transition">← 戻る</button>} />
      <BookStage className="manual">
        <nav aria-label="マニュアルの項目">
          {CATEGORIES.map(cat => (
            <button key={cat.id} type="button" onClick={() => { setSelectedCategory(cat.id); window.scrollTo(0, 0); }} aria-current={selectedCategory === cat.id ? 'page' : undefined}>
              {cat.label}
            </button>
          ))}
        </nav>
        {/* 項目を替えるたびに板が開き直す（key） */}
        <article key={selectedCategory} data-manual-body className="bg-surface-2">
          <h2>{CATEGORIES.find(c => c.id === selectedCategory)?.label}</h2>
          <ManualContent category={selectedCategory} />
        </article>
      </BookStage>
    </ScreenShell>
  );
};

export default ManualScreen;
