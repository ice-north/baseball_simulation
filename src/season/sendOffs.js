// 送り出し（`components/motion/SendOff.jsx`）に出す人と言葉を決める。読むだけ。

// 大きく見せるので、表の1字（投・捕・右…）ではなく言葉で書く
const ROLES = { pitcher: '投手', catcher: '捕手', first: '一塁手', second: '二塁手', third: '三塁手', short: '遊撃手', left: '左翼手', center: '中堅手', right: '右翼手', dh: '指名打者' };
const roleOf = (p) => [ROLES[p.position], p.age && `${p.age}歳`].filter(Boolean).join('・');
const PATH = { corporate: '社会人野球', independent: '独立リーグ', club: 'クラブチーム', retired: '野球を引退' };
const PATH_ORDER = ['retired', 'club', 'independent', 'corporate'];

function careerNote(entry) {
  const { batting, pitching } = entry.careerStats || {};
  if (entry.position === 'pitcher') return pitching?.wins > 0 ? `通算${pitching.wins}勝` : null;
  return batting?.hits > 0 ? `通算${batting.hits}安打${batting.homeruns > 0 ? ` ${batting.homeruns}本塁打` : ''}` : null;
}

/** 大学の卒業（自分のチームの4年生）。NPB に指名された選手を最後に置く */
export function graduationSendOff(report, team) {
  const grads = (report.graduated || []).filter((g) => g.team === team)
    .sort((a, b) => PATH_ORDER.indexOf(a.path) - PATH_ORDER.indexOf(b.path))
    .map((g) => ({ name: g.name, role: ROLES[g.position] || '', to: g.nextYearTeam || PATH[g.path] || '', note: careerNote(g) }));
  const drafted = (report.npbDrafted || []).filter((d) => d.team === team)
    .map((d) => ({ name: d.name, role: ROLES[d.position] || '', to: d.npbTeam, note: d.draftRound, lead: true }));
  return [...grads, ...drafted];
}

/** 社会人・クラブ・独立の、チームを去る選手（引退を後に置く）。`staff`: コーチとして残る選手の id */
export function departureSendOff({ released = [], retired = [], staff = new Set() }) {
  return [
    ...released.map((p) => ({ name: p.name, role: roleOf(p), to: '退団' })),
    ...retired.map((p) => ({ name: p.name, role: roleOf(p), to: staff.has(p.id) ? '引退し、コーチへ' : '現役を引退' })),
  ];
}

/** 最後の大会を終えた4年生の名前。プロに指名された選手を先に置く（年の終わりまで名簿に居る＝`proPick`） */
export const finalSeniors = (teamData, npbDrafted, team) => [
  ...(npbDrafted || []).filter((d) => d.team === team).map((d) => d.name),
  ...(teamData?.players || []).filter((p) => p.universityYear >= 4 && !p.proPick).map((p) => p.name),
];
