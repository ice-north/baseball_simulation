import React, { useState } from 'react';
import { RANK_LABELS, RANK_ORDER } from '../utils/constants.js';
import { UNIVERSITY_TEAMS, UNIVERSITY_REGIONS, SPECIALTY_LABELS } from '../university/universityTeamsData.js';
import SelectShell from './select/SelectShell.jsx';
import DecideBar from './select/DecideBar.jsx';
import TeamSelectCard from './select/TeamSelectCard.jsx';

const getBestRank = (teams) => teams.reduce((best, t) => RANK_ORDER[t.rank] < RANK_ORDER[best] ? t.rank : best, 'D');

const UniversityTeamSelectScreen = ({ onSelect, onBack }) => {
  const [selectedRegion, setSelectedRegion] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);

  if (!selectedRegion) {
    return (
      <SelectShell mode="university" step={2} title="リーグ選択" sub="所属するリーグを選んでください" fitHeight={false} onBack={onBack}>
          <div className="pick-grid is-3">
            {UNIVERSITY_REGIONS.map(region => {
              const teams = UNIVERSITY_TEAMS.filter(t => t.region === region.id);
              const numDivisions = region.divisions || 1;
              const perDiv = numDivisions >= 2 ? Math.floor(teams.length / numDivisions) : 0;
              const leagueRank = getBestRank(teams);
              return (
                <button key={region.id} type="button" onClick={() => setSelectedRegion(region)} className="pick-card">
                  <span className="pick-card-head"><strong>{region.name}</strong><b className="pick-rank">{leagueRank}</b></span>
                  <span className="pick-names">{teams.map(t => <span key={t.id}>{t.name}<b>{t.rank}</b></span>)}</span>
                  {/* 内訳は下端に固定し、どのカードも「見出し / 校名 / 内訳」の3段で揃える */}
                  <small>{teams.length}校　{numDivisions >= 2
                    ? `${Array.from({ length: numDivisions }, (_, d) => `${d + 1}部${perDiv}校`).join(' + ')}（入替制）`
                    : '1部制'}</small>
                </button>
              );
            })}
          </div>
      </SelectShell>
    );
  }

  // チーム選択画面
  const teams = UNIVERSITY_TEAMS.filter(t => t.region === selectedRegion.id);
  const numDivisions = selectedRegion.divisions || 1;
  const perDiv = numDivisions >= 2 ? Math.floor(teams.length / numDivisions) : 0;
  const hasDivisions = numDivisions >= 2;

  // ⚠ 校名とランク文字だけのカードだった。`budget` と `specialties` は
  //    データにあるのにどこにも出ておらず、6校が見た目でも中身でも区別できなかった
  const renderTeamButton = (team) => (
    <TeamSelectCard
      key={team.id}
      name={team.name}
      rank={team.rank}
      note={RANK_LABELS[team.rank]}
      meter={{ label: '強化予算', value: team.budget, max: 100 }}
      chips={(team.specialties || []).map(k => SPECIALTY_LABELS[k] || k)}
      selected={selectedTeam?.id === team.id}
      onClick={() => setSelectedTeam(team)}
    />
  );

  return (
    <SelectShell
      title={selectedRegion.name}
      sub="監督を務めるチームを選んでください"
      mode="university"
      step={3}
      decide={selectedTeam && (
        <DecideBar
          id={selectedTeam.id}
          name={selectedTeam.name}
          rank={selectedTeam.rank}
          note={RANK_LABELS[selectedTeam.rank]}
          label={`${selectedTeam.name}で始める`}
          onDecide={() => onSelect(selectedTeam)}
        />
      )}
      onBack={() => { setSelectedRegion(null); setSelectedTeam(null); }}
      backLabel="リーグ選択に戻る"
    >
        {hasDivisions ? (
          <>
            {Array.from({ length: numDivisions }, (_, d) => {
              const divTeams = teams.slice(d * perDiv, (d + 1) * perDiv);
              return (
                <div key={d}>
                  <h3 className="pick-division">{d + 1}部</h3>
                  <div className="pick-grid is-3">
                    {divTeams.map(renderTeamButton)}
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <div className="pick-grid is-3">
            {teams.map(renderTeamButton)}
          </div>
        )}

    </SelectShell>
  );
};

export default UniversityTeamSelectScreen;
