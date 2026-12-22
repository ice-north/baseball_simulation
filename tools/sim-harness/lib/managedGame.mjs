// 采配の試合を、画面（React）を開かずに進める道具。
// useManagedGame.jsx が作る managedCtx と同じ形の偽の state を持ち、1球・バント・交代・書き戻しは本物を呼ぶ。
// ⚠ フックの中の小さな手続き（成績の足し方・失点の付け先）はここに写してある。フックを変えたら合わせる。
//
//   const g = managedGame(home, away, { user, auto })   // user＝人の球団、auto＝おまかせ采配
//   g.pitch() / g.bunt() / g.sub(side, idA, idB) / g.finish()   g.s＝いまの state、g.log＝勝敗の帳簿
import { executeSetupManagedGame } from '../../../src/game/gameSetup.js';
import { executeThrowPitch } from '../../../src/game/managed/throwPitch.js';
import { executeBunt } from '../../../src/game/managed/bunt.js';
import { executeSubstituteClick } from '../../../src/game/managed/substitution.js';
import { moundPitcherOf, decisionPitcherId } from '../../../src/game/managed/onField.js';
import { createManagedTacticsMemory, runManagedTactics } from '../../../src/game/managedTactics.js';
import { createDecisionLog, observeDecisionLog } from '../../../src/game/pitcherDecisions.js';
import { createSequence } from '../../../src/game/pitchSequence.js';
import { makeRunner, chargedPitcherId } from '../../../src/game/baseState.js';
import { createSlotLog } from '../../../src/game/gameSlots.js';
import { BALL_EFFECTS } from '../../../src/utils/constants.js';

export function managedGame(home,away,{user=home,auto=true,max=12}={}){
 const s={selectedSubstituteHome:null,selectedSubstituteAway:null};
 const g={s,user,auto};
 const set=new Proxy({},{get:(_,k)=>{ if(!k.startsWith('set'))return undefined; const n=k[3].toLowerCase()+k.slice(4); return v=>{s[n]=typeof v==='function'?v(s[n]):v;}}});
 const S={}; for(const k of ['Count','Bases','Outs','Inning','Score','GameOver','GameStarted','RemainingPitches','SimMode','InningScores','ExtraInningScores','TeamHits','TeamErrors','IsTopInning','GameLog','LastResult','HomeTeam','AwayTeam','CurrentStamina','ManagedGameInfo','ScreenMode','SelectedSubstituteHome','SelectedSubstituteAway'])S['set'+k]=set['set'+k];
 const ref=v=>({current:v});
 const outOccurredRef=ref(false),info=ref(null),mem=ref(createManagedTacticsMemory()),pitchSeqRef=ref({key:null,seq:createSequence()}),slot=ref(createSlotLog()),err=ref(0);
 const log=createDecisionLog();
 executeSetupManagedGame({...S,outOccurredRef,managedGameInfoRef:info},{gameId:1,home,away,otherGames:[]});
 s.gameStarted=true;
 const one={forceSteal:false,forceSwing:false,intentionalWalk:false};
 const strategy={pitchTypeIndexRef:ref('auto'),pitchAimRef:ref('auto'),battingApproachRef:ref('normal'),batGuessTypeRef:ref('auto'),batGuessZoneRef:ref('auto'),forceSwingRef:ref(false),snapshot:()=>({...one}),consumeOneShot:()=>{for(const k in one)one[k]=false;}};
 g.one=one; g.log=log; g.mem=mem; g.slot=slot;
 g.ctx=()=>{ const top=s.isTopInning; const st={...s};
  const off=()=>top?st.awayTeam:st.homeTeam, def=()=>top?st.homeTeam:st.awayTeam;
  const gb=()=>off().players.find(p=>p.battingOrder===off().currentBatterOrder)||off().players[0];
  const gp=()=>moundPitcherOf(def())||def().players[8];
  const gc=()=>def().players.find(p=>p.isStarter&&p.position==='catcher'&&!p._isDH)||def().players[7];
  const add=(b,d)=>{const n={...(b||{})};for(const[k,v]of Object.entries(d))n[k]=(n[k]||0)+(v||0);return n;};
  const upd=(t,id,f)=>S[t==='home'?'setHomeTeam':'setAwayTeam'](p=>({...p,players:p.players.map(x=>x.id===id?f(x):x)}));
  const ub=(id,t,d)=>upd(t,id,p=>({...p,stats:{...(p.stats||{}),batting:add(p.stats?.batting,d)},gameStats:add(p.gameStats,d)}));
  const up=(id,t,d)=>upd(t,id,p=>({...p,stats:{...(p.stats||{}),pitching:add(p.stats?.pitching,d)}}));
  const ter=(r,o,u=0)=>r<=0?0:(o+err.current)>=3?0:Math.max(0,r-u);
  return {...st,...S,maxExtraInnings:max,userTeamName:user,ballEffects:BALL_EFFECTS,strategy,pitchSeqRef,tacticsMemoryRef:mem,outOccurredRef,inningErrorOutsRef:err,slotLogRef:slot,
  getCurrentBatter:gb,getCurrentPitcher:gp,getCurrentCatcher:gc,getDefenseTeam:def,batterAsRunner:(e=false)=>makeRunner(gb(),top?'away':'home',e,gp()?.id),
  advanceBatter:()=>S[top?'setAwayTeam':'setHomeTeam'](p=>({...p,currentBatterOrder:p.currentBatterOrder>=9?1:p.currentBatterOrder+1})),
  updateBatterStats:ub,updatePitcherStats:up,addAtBatResult:(id,t,l)=>upd(t,id,p=>({...p,gameStats:{...p.gameStats,atBatResults:[...(p.gameStats?.atBatResults||[]),l]}})),
  takeEarnedRuns:ter,recordRunsToCurrentPitcher:(r,o,u=0,runner=null)=>{if(r>0)up((def().players.find(x=>x.id===chargedPitcherId(runner))||gp()).id,top?'home':'away',{runsAllowed:r,earnedRuns:ter(r,o,u)});},resetEarnedRunTracking:()=>{err.current=0;},
  applyCpuTactics:()=>{const {changed,updates,messages}=runManagedTactics({memory:mem.current,homeTeam:st.homeTeam,awayTeam:st.awayTeam,inning:st.inning,isTopInning:top,outs:st.outs,score:st.score,bases:st.bases,controls:{home:home!==user||g.auto,away:away!==user||g.auto}});
    for(const[k,m]of[['setHomeTeam',updates.home],['setAwayTeam',updates.away]])if(m.size)S[k](p=>({...p,players:p.players.map(x=>m.has(x.id)?{...x,...m.get(x.id)}:x)}));g.msgs=messages;g.upd=updates;return changed;}};};
 g.observe=()=>observeDecisionLog(log,{score:s.score,pitcherIds:{home:decisionPitcherId(log,'home',s.homeTeam,s.isTopInning),away:decisionPitcherId(log,'away',s.awayTeam,s.isTopInning)}});
 g.pitch=()=>{executeThrowPitch(g.ctx());g.observe();};
 g.sub=(side,a,b)=>{executeSubstituteClick(g.ctx(),side,a);executeSubstituteClick(g.ctx(),side,b);g.observe();};
 g.bunt=()=>{executeBunt(g.ctx());g.observe();};
 g.finish=(max=3000)=>{let k=0;while(!s.gameOver&&k++<max)g.pitch();return s.gameOver;};
 g.observe(); return g;}
