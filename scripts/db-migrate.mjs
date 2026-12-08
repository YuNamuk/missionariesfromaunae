#!/usr/bin/env node
/**
 * **db/migrations/*.sql 를 운영 DB 에 적용한다** (2026-12-08 관리자 지시:
 * 「Missionaries(cloud)에서 SQL 실행할 경우 자동으로 반영되도록 길을 만들어 두고」).
 *
 * 길: DB 함수 `public.apply_migration(name, sql, approved)` 를 **서비스 열쇠로** 부른다(PostgREST RPC).
 *   함수 정의는 `db/migrate-function.sql` — 익명·로그인 사용자는 못 부른다.
 *   적용한 파일은 `public._migrations` 에 이름·체크섬으로 남고, 두 번째부터는 건너뛴다.
 *
 * 언제 도나:
 *   - **운영 빌드 때 자동**(`prebuild` → `VERCEL_ENV=production` 일 때만). Preview 빌드는 손대지 않는다 —
 *     가지에 올린 SQL 이 운영 DB 를 바꾸면 안 되므로.
 *   - 손으로: `node scripts/db-migrate.mjs` (클라우드 세션은 `NODE_USE_ENV_PROXY=1` 을 붙인다).
 *     `--dry` 는 무엇을 돌릴지만 보인다.
 *
 * ⚠ 이미 적용한 파일을 고치면 막힌다(체크섬) — 고칠 것은 **새 파일**로 적는다.
 * ⚠ 지우는 SQL(drop table·truncate·delete from …)은 막힌다 — 관리자 승인 뒤 이름 끝을 `.approved.sql` 로.
 * ⚠ 실패하면 운영 빌드도 멈춘다 — DB 가 안 바뀐 채 그 DB 를 믿는 코드가 나가지 않게.
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'db', 'migrations');
const dry = process.argv.includes('--dry');
const inBuild = process.argv.includes('--build');
if (inBuild && process.env.VERCEL_ENV !== 'production') {
  console.log(`[db-migrate] ${process.env.VERCEL_ENV || '로컬'} 빌드 — 운영 빌드에서만 적용한다. 건너뜀.`);
  process.exit(0);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dry && (!url || !key)) {
  console.error('[db-migrate] NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없다.');
  process.exit(inBuild ? 1 : 2);
}
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : [];
let applied = 0;
for (const name of files) {
  const sql = fs.readFileSync(path.join(dir, name), 'utf8');
  if (dry) { console.log(`[db-migrate] (dry) ${name}`); continue; }
  const r = await fetch(`${url}/rest/v1/rpc/apply_migration`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_name: name, p_sql: sql, p_approved: name.endsWith('.approved.sql') }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    console.error(`[db-migrate] ✗ ${name}: ${body?.message ?? r.status}`);
    process.exit(1);
  }
  if (body === 'applied') { applied++; console.log(`[db-migrate] ✓ ${name} 적용`); }
}
console.log(`[db-migrate] 끝 — 새로 적용 ${applied}개 · 파일 ${files.length}개`);
