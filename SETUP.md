# 새 환경 만들기 (Supabase + Vercel)

**새 Supabase 프로젝트 → 스키마 → 초기 적재 → 관리자 → Vercel 배포** 순서다.
이미 돌아가는 운영 환경의 일상 작업(배포·DB 변경·관리자 요청)은 [docs/CLOUD.md](docs/CLOUD.md)를 본다.
2026-12-08 현재 코드 기준으로 다시 썼다(E10). 처음 판(인물 11·장소 8, DB 우선 구조)은 git 이력에 있다.

---

## 0. 데이터 구조 먼저

- 사이트의 **기본 데이터는 코드**다: `lib/data/*`(인물 59명, 장소·연표·관계·자료). DB 없이도 사이트가 뜬다.
- **DB는 덮어쓰기(오버레이)**다: 관리자 화면에서 고친 값만 DB에 있고, 공개 페이지가 코드 데이터 위에 덮는다.
  - `people` 표: 인물 기본 정보 수정값. **표에 행이 있는 인물만 관리자 화면에서 편집할 수 있다**(2026-12-08 운영 38행 — 사이트 59명 중 21명은 행이 없음, IMPROVEMENTS E11).
  - `app_settings`(키-값 JSONB): 번역·콘텐츠·인터뷰·컬럼·권한·운영 큐. 키 규약과 공개 범위는 [CLAUDE.md](CLAUDE.md) 「app_settings 키 규약」.
- 공개 페이지의 DB 읽기는 `lib/db/public-data.ts` 한 곳(5분 캐시), 쓰기는 `/api/admin/*`(역할 확인 후 service role).

## 1. Supabase 프로젝트

1. <https://app.supabase.com> → **New project**. Region은 `Northeast Asia (Seoul)` 권장(Vercel 함수 리전이 서울 `icn1`, `vercel.json`).
2. Database Password는 따로 보관.

## 2. 스키마

새 프로젝트에는 한 번 손으로 넣는다. 그 뒤의 변경은 파일로 자동 적용된다.

1. SQL Editor에서 [`db/schema.sql`](db/schema.sql) 전체 실행 — 테이블·RLS(공개 읽기 범위 포함).
2. 같은 곳에서 [`db/migrate-function.sql`](db/migrate-function.sql) 실행 — 자동 적용 함수 `apply_migration`.
3. 이후 `db/migrations/*.sql`은 운영 빌드가 아직 안 돌린 것만 적용한다(`scripts/db-migrate.mjs`, Preview 빌드는 건너뜀). 새 프로젝트에서 바로 맞추려면 `npm run db:migrate`.
4. Storage에 공개 버킷 `portraits` 생성 — 관리자 사진 업로드(`/api/admin/upload-photo`)가 원본·컬러본을 여기에 올린다.

> `app_settings`의 익명 읽기는 공개 접두사·키만 허용한다(`lib/db/settings-scope.ts` = `db/schema.sql` 정책, 두 곳을 함께 고친다). 권한 명단·제안·운영 큐는 서버 API로만 읽힌다.

## 3. 환경변수

이름과 설명은 [`.env.example`](.env.example)이 전부다. 넣는 곳:

| 어디 | 무엇 |
|---|---|
| 로컬 `.env.local` | `cp .env.example .env.local` 후 Supabase 3개 + 필요한 것 |
| Vercel → Settings → Environment Variables | Supabase 3개(service role은 Sensitive), `ADMIN_EMAIL`, 필요하면 `NEXT_PUBLIC_SITE_URL`·`VERCEL_DEPLOY_HOOK_URL`·`ANTHROPIC_API_KEY`·`GEMINI_API_KEY`. **Production과 Preview가 같은 DB를 가리킨다**(별도 개발 DB 없음) |
| Claude 클라우드 세션 | [docs/CLOUD.md](docs/CLOUD.md) 「환경 설정」 |

`NEXT_PUBLIC_*`는 빌드 때 박히므로 바꾸면 재배포한다.

## 4. 초기 적재 — **빈 DB에서만**

```bash
npm install
npm run db:seed
```

`scripts/seed.ts`는 코드 데이터를 DB에 넣는다. **반복 실행은 안전하지 않다**:
- `people`·`places`·관계·자료·연도·용어(`app_settings`)를 코드 값으로 **덮어쓴다** → 관리자가 고친 값이 사라진다.
- 하위 장소(`place_subsites`)·연표(`timeline_events`)·인물-자료 연결(`person_resources`)은 **전부 지우고 다시 넣는다**.
- 실행마다 출처(`sources`) 행이 하나씩 늘고, 전체를 묶는 트랜잭션이 없어 중간에 실패하면 반쯤 바뀐 채 남는다.

운영 DB에는 돌리지 않는다(CLAUDE.md 3번: 데이터 덮어쓰기·삭제는 계획 보고 후 승인). 특정 인물 행만 채우는 일은 별도 스크립트로 한다.

## 5. 관리자

- `/admin` 로그인은 Supabase Auth — 이메일·비밀번호, 또는 Google(Authentication → Providers에서 Google을 켜고, Redirect URL에 운영 주소의 `/admin`을 넣는다).
- `ADMIN_EMAIL`의 계정이 처음 전체 관리자(super)가 된다. 다른 사람의 역할은 `/admin` 사용자 관리에서 준다 — [docs/rbac-roles.md](docs/rbac-roles.md).

## 6. 로컬 실행

```bash
npm run dev      # http://localhost:3000 — predev가 썸네일(public/thumbs)을 만든다
```

`/`(지도), `/dictionary`, `/people/hhunderwood`가 뜨면 된다. DB 키가 없으면 코드 데이터만으로 동작한다.

## 7. Vercel 배포

1. <https://vercel.com/new>에서 GitHub 저장소 Import(Next.js 자동 인식, 루트 그대로).
2. 3절의 환경변수 등록 → 배포.
3. 이후 `main` 푸시 = 프로덕션 배포, 다른 브랜치 = Preview. 빌드 순서는 `prebuild`(DB 변경 적용 → 썸네일 → 번역 내보내기) → `next build`.
4. (선택) Deploy Hook을 만들어 `VERCEL_DEPLOY_HOOK_URL`에 넣으면 `/admin`의 '사이트에 적용' 버튼이 재배포한다.

Hobby 요금제 한도(함수 리전 1개, 이미지 최적화·데이터 캐시 월 한도)는 [docs/CLOUD.md](docs/CLOUD.md) 「데이터 흐름」.

---

## 수집기(`/api/ingest`) — 기본 꺼짐

`INGEST_TOKEN`이 없으면 404로 꺼진다(E3). 켜면 공개 URL을 `ingestion_candidates`에 `pending`으로 쌓지만, **그 후보를 검토·승격하는 화면이나 스크립트는 저장소에 없다**. 유지할지는 CLAUDE.md 「현재 우선 지시사항」 3번에서 결정 대기 중이다. 관리자 화면의 '후보' 탭은 이것과 별개인 Wikidata 흐름(`app_settings.wd_candidates`)이다.
