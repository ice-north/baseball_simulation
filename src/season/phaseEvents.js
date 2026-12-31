// 日付で決まる節目（ドラフト・契約更改・トライアウトなど）。その日に着いたら起こす側（`dateProgress/dayEvents.js`）と、
// 前の日に止まる側（`dateProgress/bulkStops.js`）が同じ表を読む。
import { getNPBDraftDay } from './seasonManager.js';

// 節目の表示名と説明（確認の窓と、前の日の知らせ）
export const PHASE_EVENT_INFO = {
  draft: { label: 'ドラフト会議', desc: 'プロ野球ドラフト会議が始まります。チームの有力選手が指名される可能性があります。' },
  contract: { label: '契約更改', desc: '選手との契約更改を行います。戦力外通告もこのフェーズで実施します。' },
  corporate_departure: { label: '退団処理', desc: '引退・戦力外の選手が退団します。' },
  corporate_scout: { label: 'スカウト入団', desc: '新戦力のスカウト・獲得を行います。' },
  club_recruit: { label: 'クラブ補強', desc: '新メンバーの獲得を行います。' },
  tryout: { label: 'トライアウト', desc: '新戦力の獲得のためトライアウトを実施します。' },
  university_scout: { label: 'スポーツ推薦', desc: '推薦スカウトの最終決定を行います。' },
  budget_settlement: { label: '予算決算', desc: '今シーズンの収支を確定します。' },
  offseason: { label: 'オフシーズン', desc: 'シーズンが終了しました。表彰・引退・進路決定を行います。' },
};

/** その日に着いたら起こす節目の名前。無ければ null。`mode` は `{ university, corporate, club }` */
export function phaseEventOn({ year, month, day }, { university, corporate, club }) {
  if (month === 10 && day === getNPBDraftDay(year)) return 'draft';
  // 大学に契約更改とトライアウトは無い
  if (month === 11 && day === 9 && !university) return corporate ? 'corporate_departure' : 'contract';
  if (month === 11 && day === 10 && !university) return corporate ? (club ? 'club_recruit' : 'corporate_scout') : 'tryout';
  if (month === 11 && day === 29 && university) return 'university_scout';
  if (month === 11 && day === 30 && corporate && !club) return 'budget_settlement';
  if (month >= 12 || (month === 11 && day >= 30)) return 'offseason';
  return null;
}

/** 大学の夏季合宿を始める日（8月20日から。済んだ年は `summerCampDone`） */
export const isSummerCampDay = (seasonData, { month, day }) => month === 8 && day >= 20 && !seasonData.summerCampDone;
