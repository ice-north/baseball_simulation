// ============================================================
// アプリ全体のエラー境界 - src/components/AppErrorBoundary.jsx
//
// どこか1画面のレンダリング例外でアプリ全体が白画面になるのを防ぐ。
// クラッシュ時は現在のゲーム状態を「緊急保存」し、進行中データを守る。
// ============================================================
import React from 'react';
import './shell/ask.css';
import { getGameSnapshot } from '../game/crashRecovery.js';
import { saveEmergency } from '../game/saveSystem.js';

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, emergencySaved: false, emergencySaving: false, showDetail: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('アプリでエラーが発生しました:', error, info);
    // 現在のゲーム状態を緊急保存（状態の写しはここで同期的に取り、書き込みは非同期）
    let pending = null;
    try {
      const snap = getGameSnapshot();
      if (snap && snap.seasonData) pending = saveEmergency(snap);
    } catch (e) { /* 緊急保存の失敗はここで握りつぶす */ }
    if (!pending) {
      this.setState({ emergencySaved: false });
      return;
    }
    this.setState({ emergencySaving: true });
    pending
      .then(saved => this.setState({ emergencySaved: !!saved, emergencySaving: false }))
      .catch(() => this.setState({ emergencySaved: false, emergencySaving: false }));
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    const err = this.state.error;
    const msg = err?.message || String(err || '不明なエラー');

    return (
      <div className="crash">
        <div role="alert">
          <h1>予期しないエラーが発生しました</h1>
          <p>
            ご迷惑をおかけします。アプリを再読み込みして続行してください。
            {this.state.emergencySaved
              ? '進行中のデータは自動でバックアップしました（タイトル画面の「緊急バックアップが見つかりました」から戻せます）。'
              : 'セーブ済みのデータは保持されています。'}
          </p>
          <p className={`crash-note ${this.state.emergencySaved ? 'is-ok' : ''}`}>
            {this.state.emergencySaving
              ? '進行中データを緊急バックアップしています（再読み込みは完了まで待ってください）'
              : this.state.emergencySaved
              ? '緊急バックアップを作成しました'
              : '進行中データの緊急バックアップは作成されませんでした（直近のセーブは無事です）'}
          </p>
          <button type="button" onClick={() => window.location.reload()}>アプリを再読み込み</button>
          <button type="button" onClick={() => this.setState(s => ({ showDetail: !s.showDetail }))}>
            {this.state.showDetail ? 'エラー詳細を隠す' : 'エラー詳細を表示'}
          </button>
          {this.state.showDetail && <pre>{msg}{err?.stack ? '\n\n' + err.stack : ''}</pre>}
        </div>
      </div>
    );
  }
}
