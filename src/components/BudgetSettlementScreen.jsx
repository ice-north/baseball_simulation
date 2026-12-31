import { nextSeasonPlayers } from '../season/proPicks.js';
import { Roll } from './motion/Roll.jsx';
import React from 'react';
import DataStage, { StackBars } from './motion/DataStage.jsx';
import { NextBar } from './motion/YearBoard.jsx';
import { ScreenHeader, ScreenShell } from './GameUIComponents.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { getPlayerSalary, getStaffSalary } from '../corporate/staffData.js';
import { budgetBreakdown, applyBudgetDeficitPenalty } from '../corporate/corporateInit.js';

const BudgetSettlementScreen = ({ seasonData, onComplete }) => {
  const userTeamName = seasonData?.settings?.teamNames?.[0]
    || Object.keys(TEAMS_DATA).find(n => TEAMS_DATA[n]?.corporateData);
  const teamData = TEAMS_DATA[userTeamName];
  const cd = teamData?.corporateData;
  const staff = cd?.staff || [];
  const players = nextSeasonPlayers(teamData);

  const { baseBudget, reputationBonus, managingBonus, tournamentBonus, sponsorIncome, total: totalBudget } = budgetBreakdown(cd, staff);

  const playerSalary = players.reduce((sum, p) => sum + getPlayerSalary(p), 0);
  const staffSalary = staff.reduce((sum, s) => sum + getStaffSalary(s), 0);
  const totalExpense = playerSalary + staffSalary;
  const balance = totalBudget - totalExpense;
  const isDeficit = balance < 0;

  const handleConfirm = () => {
    if (isDeficit && cd) {
      cd.budgetDeficit = Math.abs(balance);
      const deficitRate = Math.min(1, Math.abs(balance) / baseBudget);
      cd.scoutPenalty = Math.min(4, Math.round(deficitRate * 5));
      const penalties = applyBudgetDeficitPenalty(teamData);
      if (penalties && penalties.length > 0) {
        onComplete(penalties);
        return;
      }
    } else if (cd) {
      cd.budgetDeficit = 0;
      cd.scoutPenalty = 0;
    }
    onComplete(null);
  };

  const incomeRow = {
    label: '収入', total: totalBudget, parts: [
      { label: '基本予算', value: baseBudget, tone: 0 }, { label: '注目度', value: reputationBonus, tone: 1 }, { label: '経営手腕', value: managingBonus, tone: 3 },
      { label: '大会成績', value: tournamentBonus, tone: 2 }, { label: 'スポンサー', value: sponsorIncome, tone: 4 },
    ].filter(p => p.tone === 0 || p.value > 0),
  };
  const expenseRow = {
    label: '支出', total: totalExpense, parts: [
      { label: `選手年俸（${players.length}名）`, value: playerSalary, tone: 0 }, { label: `スタッフ人件費（${staff.length}名）`, value: staffSalary, tone: 1 },
    ],
  };

  return (
    <ScreenShell width="mid">
      <ScreenHeader title="年度末決算" sub="11月30日。退団・入団・スタッフ整理・スポンサー契約を踏まえた最終決算です" />
      <DataStage className="settle">
        <div className="bg-surface-2 p-5"><StackBars rows={[incomeRow, expenseRow]} unit="万円" /></div>
        <div className={`settle-left${isDeficit ? ' is-red' : ''}`}>
          <span>収支</span>
          <b><Roll value={`${balance >= 0 ? '+' : ''}${balance.toLocaleString()}`} /><small>万円</small></b>
          <p>{isDeficit
            ? '予算超過です。チームの注目度が下がり、スポンサーが離れることがあります。来季のスカウト活動も制限されます。'
            : '健全な経営を維持しています。'}</p>
        </div>
      </DataStage>
      <NextBar>
        <button onClick={handleConfirm} className={isDeficit ? 'btn-danger px-10 py-3 text-lg' : 'btn-primary'}>
          {isDeficit ? '赤字を確定してオフシーズンへ' : 'オフシーズンへ進む'}
        </button>
      </NextBar>
    </ScreenShell>
  );
};

export default BudgetSettlementScreen;
