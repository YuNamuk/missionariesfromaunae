-- 마이그레이션 자동 적용 길 (2026-12-08, 포털 세션 · 관리자 지시)
create table if not exists public._migrations (
  name text primary key,
  checksum text not null,
  applied_at timestamptz not null default now(),
  applied_by text
);
alter table public._migrations enable row level security;
revoke all on public._migrations from anon, authenticated;

create or replace function public.apply_migration(p_name text, p_sql text, p_approved boolean default false)
returns text language plpgsql security definer set search_path = public as $fn$
declare v_sum text := md5(p_sql); v_old text;
begin
  if p_name !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]+(\.approved)?\.sql$' then
    raise exception '파일 이름 꼴이 아닙니다(YYYY-MM-DD-이름.sql): %', p_name;
  end if;
  select checksum into v_old from public._migrations where name = p_name;
  if found then
    if v_old <> v_sum then
      raise exception '이미 적용한 파일의 내용이 바뀌었습니다: % — 고칠 것은 새 파일로 적으십시오', p_name;
    end if;
    return 'skipped';
  end if;
  if not p_approved and p_sql ~* '(drop\s+(table|schema|column|database|function|view)|truncate|delete\s+from|alter\s+table\s+\S+\s+drop\s)' then
    raise exception '지우는 SQL 입니다 — 관리자 승인 뒤 파일 이름 끝을 .approved.sql 로 하십시오: %', p_name;
  end if;
  execute p_sql;
  insert into public._migrations(name, checksum, applied_by) values (p_name, v_sum, current_user);
  return 'applied';
end $fn$;
revoke all on function public.apply_migration(text, text, boolean) from public, anon, authenticated;
grant execute on function public.apply_migration(text, text, boolean) to service_role;
notify pgrst, 'reload schema';
