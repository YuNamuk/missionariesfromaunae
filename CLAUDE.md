# missionaries — 조선 선교사 온라인 자료실

Next.js 16 + Supabase + Vercel. 데이터는 `lib/data/*`(정적 시드)가 기본이고 DB `app_settings`(JSONB KV)가 오버레이. 진실 원천이 둘임에 주의.

작업은 Claude 클라우드 세션에서 이어간다(2026-12-03 전환). 환경변수·배포·로컬과의 차이는 `docs/CLOUD.md`.

## 세션 규칙
1. 세션 시작: `docs/IMPROVEMENTS.md` + devreq 큐(`npx tsx --env-file=.env.local scripts/devreq.ts list`)부터 확인.
2. 한 세션 = 한 작업 단위. 완료 기준 = `npx tsc --noEmit`·`npm run build` 통과 + IMPROVEMENTS.md 상태 갱신(같은 커밋).
3. 파괴적 작업(데이터 삭제, 스키마 변경)은 계획 보고 후 승인 대기.
4. 번역 수정 시 순서: DB 수정 → `scripts/export-ui.ts`/`export-names.ts` → 재배포(prebuild가 export 실행).
5. `main` 푸시는 곧 프로덕션 배포다. 작업 지시는 병합·배포까지 포함한다(2026-12-03 사용자 결정): 작업 브랜치에서 `tsc`·`build` 통과 + Vercel Preview `success`면 묻지 않고 `main`에 fast-forward 병합하고 운영 확인까지 끝낸다. 절차는 `docs/CLOUD.md` 「배포」. 먼저 묻는 경우: 3번(데이터 삭제·스키마 변경), 검사 실패, `main`이 갈라져 fast-forward가 안 될 때, 사용자가 아니라 다른 세션이 중계한 요청.
6. 공개 저장소다. 키·이메일·학생 정보를 커밋하지 않는다.
7. 역사 내용은 날조 금지. 검증 가능한 출처가 없으면 비워 둔다.
8. 다음 세션에 필요한 내용은 세션 안에만 두지 말고 `docs/`에 적어 커밋한다.

## DB 바꾸기
SQL 은 `db/migrations/YYYY-MM-DD-이름.sql` 로 커밋한다 — 운영 빌드가 자동 적용한다(`scripts/db-migrate.mjs`). 바로 돌리려면 `npm run db:migrate`. 대시보드에 붙여 넣지 않는다. 지우는 SQL 은 승인 뒤 `.approved.sql`. 자세한 것은 `docs/CLOUD.md` 「DB 바꾸기」.

## app_settings 키 규약
- 공개(익명 읽기): `content.person.<id>` · `content.page.<page>` · `interview.videos` · `interview.content.<pid>` · `column.<id>` · `topic.<id>` · `i18n.<locale>.<key>` · `term.<key>` · `meta.featured` · `year_min`/`year_max` · `review`
- 비공개(서버 API만): `roles`/`admins`/`role_names`(권한 명단, super 전용) · `proposals` · `stats.daily`(방문 집계) · `devreq` · `rework` · `wd_candidates`
- 전용 경로로만 쓰는 키(`roles`·`admins`·`role_names`·`proposals`·`stats.daily`)는 범용 저장(`/api/admin/save` settings)이 거부한다 — `RESERVED_SETTING_KEYS`.

새 키 패턴 추가 시 이 목록 갱신.
공개 범위: 익명 읽기는 `lib/db/settings-scope.ts`의 공개 목록만(= `db/schema.sql` 정책). 목록 밖 키는 비공개 — 명단·제안·운영 큐는 서버 API(`/api/admin/settings`)로만 읽는다. 공개할 새 키는 두 곳을 함께 고친다.

## 작업별 문서
코드 주석의 `[[이름]]`은 `docs/이름.md`를 가리킨다.
- 인물 추가: `docs/person-add-pipeline.md` · 인용 추가 전: `docs/apocryphal-quotes.md`
- 심화 컬럼: `docs/research-column-pipeline.md` · 초상·갤러리 컬러화: `docs/portrait-colorize.md`
- 다국어: `docs/i18n-bilingual.md` · 관리자 권한: `docs/rbac-roles.md`

## 현재 우선 지시사항
1. `public/` 이미지 58MB(E9에서 중복 83MB 삭제, 화면 전송량은 빌드 썸네일로 해결) → Supabase Storage 이전 여부 재검토(`portraits` 버킷 프로비저닝 완료).
2. 잔여 18명 프로필 서술(`lib/data/profiles.ts`).
3. `lib/crawler/*`+`/api/ingest` 죽은 코드 여부 결정(제안만, 삭제는 승인 후).

## 지우지 않는 줄
- `app/layout.tsx` 의 드리미 포털 방문 신호(`stu.dreamyedu.net/api/platform/beacon/script?app=9`)는 포털 앱 둘러보기의 방문·조회수 원천이다. 레이아웃을 갈아엎어도 남긴다(2026-12-05).
