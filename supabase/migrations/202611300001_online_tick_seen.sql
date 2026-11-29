-- 定期処理（cron）が届いた時刻（リーグ管理の「自動進行の点検」。2026-11-30）。
-- ⚠ 開幕の夜、cron のジョブ `online-turn` が存在しない Supabase の関数を叩き続けて 404 になり、
--    8時間だれも気づかなかった（cron は succeeded、画面は「進行中」のまま）。
--    サーバーは定期処理が届くたびに（合言葉が通った後）この列へ時刻を書き、管理画面が
--    「届いているか」「予定を過ぎていないか」を出す（`src/online/tickHealth.js`）。
-- 既存の 202610280001・202611030001・202611230001 を適用済みの環境に続けて適用する（再実行しても同じ結果）。
-- ⚠ 適用前のサーバーでも動く（書けなければ何もしない）。適用しないと、管理画面の点検が
--    「点検の準備がまだです」のままになる。
alter table public.online_control
  add column if not exists last_tick_at timestamptz;

-- 新しい列を API（PostgREST）にすぐ見せる
notify pgrst, 'reload schema';
