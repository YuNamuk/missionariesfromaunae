-- E1: app_settings 익명 읽기를 공개 콘텐츠 키로 한정 (관리자 명단 이메일 노출 차단).
-- Supabase 대시보드 → SQL Editor 에서 한 번 실행. 다시 실행해도 같은 결과(멱등).
-- 공개 목록은 lib/db/settings-scope.ts 와 같아야 한다.
drop policy if exists "public read" on app_settings;
create policy "public read" on app_settings for select using (
  key like 'i18n.%' or key like 'content.%' or key like 'column.%' or key like 'interview.%'
  or key like 'topic.%' or key like 'term.%' or key like 'meta.%'
  or key in ('year_min', 'year_max', 'review')
);
