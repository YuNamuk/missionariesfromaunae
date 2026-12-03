# 클라우드 세션 환경 점검 (2026-12-03)

로컬 개발에서 클라우드 세션으로 옮기며 이 세션에서 **직접 확인한** 결과다. 값(열쇠·주소의 비밀 부분)은 어디에도 적지 않는다.
운영 방법(배포·관리자 요청 처리)은 [CLOUD.md](CLOUD.md)를 본다.

점검 당시 세션: 환경 `Default`(개인), 네트워크 **제한 없음**, 이 저장소용 환경변수 **0개**.
재점검(같은 날): `NEXT_PUBLIC_SUPABASE_URL`·`NEXT_PUBLIC_SUPABASE_ANON_KEY` 입력됨, `SUPABASE_SERVICE_ROLE_KEY`는 아직 없음. 빌드·로컬 기동 후 sitemap 68개 주소·인터뷰 페이지 전부 정상 응답, 운영 사이트와 작업 브랜치 Vercel 배포 모두 success.

## ① 환경 변수

`NEXT_PUBLIC_`가 붙은 것은 **빌드할 때 브라우저 코드에 박힌다**(공개값). 나머지는 서버 전용.

| 이름 | 쓰는 자리 | 공개/서버 | 없으면 |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/db/supabase.ts`, `lib/db/browser.ts`, 모든 DB 스크립트 | 공개 | DB 오버레이 없이 정적 시드로만 동작. `/admin` 로그인(브라우저 Supabase 클라이언트) 불가. devreq·rework·export 스크립트 불가 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `lib/db/supabase.ts`, `lib/db/browser.ts` | 공개 | 위와 같음 |
| `SUPABASE_SERVICE_ROLE_KEY` | `getServiceSupabase()` → 관리자 API 전부, `scripts/*`(devreq·rework·seed·export-ui·export-names·translate 등) | **서버 전용** | 관리자 저장·재배포·사진 업로드 API가 500. prebuild 번역 내보내기는 건너뜀(기존 파일 유지) |
| `SUPABASE_URL` | `lib/db/supabase.ts`, `scripts/export-*.ts` | 서버 | `NEXT_PUBLIC_SUPABASE_URL`의 대체 이름. 위 값이 있으면 불필요 |
| `ADMIN_EMAIL` | `lib/db/admin-auth.ts`, `app/api/admin/*`, `app/api/research/analyze` | 서버 | DB `admins`/`roles`가 비었을 때의 최종 관리자 판정이 빠짐. 클라우드 세션 작업에는 보통 불필요 |
| `ANTHROPIC_API_KEY` | `app/api/research/analyze`, `scripts/translate*.ts` | 서버 | 번역 스크립트·연구 분석 불가 (유료 호출) |
| `ANALYSIS_MODEL` | 위와 같은 자리 | 서버 | 기본 모델명 사용. 열쇠 아님 |
| `GEMINI_API_KEY` | `app/api/admin/upload-photo`, `scripts/colorize.ts`·`gallery-colorize.ts`·`illustrate*.ts` | 서버 | 초상 컬러화·삽화 생성 불가 (유료 호출) |
| `GEMINI_IMAGE_MODEL` | 위와 같은 자리 | 서버 | 기본 모델명 사용. 열쇠 아님 |
| `NEXT_PUBLIC_SITE_URL` | `app/layout.tsx`, `robots.ts`, `sitemap.ts`, 인물 페이지·OG 이미지 | 공개 | 기본값 `https://missionaries-khaki.vercel.app` 사용. 넣을 필요 없음 |
| `VERCEL_DEPLOY_HOOK_URL` | `app/api/admin/redeploy` | 서버 | `/admin` '사이트에 적용' 버튼이 503. **Vercel에만** 필요, 세션에는 불필요 |
| `INGEST_TOKEN` | `app/api/ingest` | 서버 | `/api/ingest`가 토큰 검사 없이 열림. Vercel 쪽 설정 사항, 세션에는 불필요 |
| `CRAWLER_USER_AGENT` | `lib/crawler/fetcher.ts` | 서버 | 기본 UA 사용 |

**세션에 넣을 것**: 필수 3개(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) + 작업에 따라 2개(`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`).
`vercel.json`은 없다. Supabase 키는 **운영 DB** 키다(별도 개발 DB 없음).

## ② 허용할 호스트

현재 환경은 네트워크 제한이 없어 아래가 모두 닿았다(`curl` 확인). 앱 전용 환경을 **제한 모드**로 만든다면 이 목록을 허용한다.

| 호스트 | 용도 | 필요 |
|---|---|---|
| `<프로젝트ref>.supabase.co` | DB·Auth·Storage(`portraits` 버킷) | 필수. 정확한 ref는 `.env.local`의 URL에서 사람이 확인(**확인 필요**) |
| `api.anthropic.com` | 번역·연구 분석 | 번역 작업 시 |
| `generativelanguage.googleapis.com` | 초상 컬러화·삽화 | 이미지 작업 시 |
| `query.wikidata.org`, `www.wikidata.org` | `scripts/wikidata-ingest.ts` | 인물 후보 수집 시 |
| `commons.wikimedia.org`, `upload.wikimedia.org` | `gallery-scan/fetch/colorize` 사진 수집 | 사진 작업 시 |
| `archive.org` | 사료 조사 | 조사 시 |
| `server.arcgisonline.com` | 지도 타일, `npm run health -- --tiles` | 점검 시 |
| `raw.githubusercontent.com` | 지도 역사 경계 GeoJSON(브라우저에서 로드) | 점검 시 |
| `missionaries-khaki.vercel.app` | 배포 확인 | 배포 확인 시 |

npm 레지스트리는 패키지 관리자 허용으로 충분하다. `fonts.googleapis.com`·`cdn.jsdelivr.net`·`www.youtube-nocookie.com`은 방문자 브라우저만 부르므로 세션에는 불필요.
**포털 `stu.dreamyedu.net`은 코드 어디에서도 부르지 않는다**(포털 밖 독립 앱). `lib/data/*`의 나머지 수십 개 도메인은 출처 링크 텍스트일 뿐 호출하지 않는다.

## ③ 새 컨테이너마다 돌릴 설치 스크립트

저장소 상위 폴더에서 이 세션이 직접 돌려 통과한 명령:

```bash
if [ -d missionariesfromaunae ]; then (cd missionariesfromaunae && npm ci --no-audit --no-fund); fi
```

이미 저장소에 `.claude/hooks/session-start.sh`(SessionStart 훅)가 있어 세션마다 `npm ci`(lock 변경 시)와 빈 `.env.local` 생성을 한다. 설치 스크립트를 환경에 넣으면 훅의 `npm ci`는 건너뛰어진다(중복 아님).

## 환경변수 받기: `npm run env:pull`

Vercel 프로젝트(`yunamuks-projects/missionaries`)의 값을 `.env.local`(gitignore 대상, 권한 600)에 합친다. 화면에는 이름과 상태만 찍는다.

```bash
npm run env:pull                       # production, 필요한 5개
npm run env:pull -- --target preview   # preview 값
npm run env:pull -- --all              # 모든 변수
npm run env:pull -- --dry-run          # 이름·상태만, 파일 안 씀
```

- 인증: 클라우드에서는 프록시가 `api.vercel.com`에 넣는 Vercel 토큰을 쓴다. 로컬에서는 `VERCEL_TOKEN`.
- **현재 막힘(2026-12-03)**: 환경의 Vercel 토큰이 `school-platform` 팀 전용이라 `yunamuks-projects`에 403. 같은 호스트에 비밀값은 하나뿐이므로, 토큰을 **두 팀을 모두 포함하는 범위**로 다시 만들어 기존 `api.vercel.com` 비밀값을 교체해야 한다(사람 작업). 교체 뒤 `npm run env:pull -- --dry-run`으로 확인.
- Vercel에서 **Sensitive**로 지정한 변수는 API로 값을 읽을 수 없다. 그런 변수는 표시대로 클라우드 환경변수에 직접 넣는다.
- 시험: 실제 API는 위 이유로 미확인. 가짜 API(`--api`)로 받기·Sensitive 표시·없는 변수·기존 줄 보존·403 안내를 확인함.

## 시험 결과 (각 1회)

| 단계 | 결과 |
|---|---|
| `npm ci` | 통과 (Node 22.23.5, npm 10.9.9, 413개 패키지, 약 11초) |
| `npx tsc --noEmit` | 통과 |
| `npm run build` | 통과. prebuild 번역 내보내기는 Supabase 환경변수가 없어 **건너뜀**(기존 `overrides.ts`/`i18n-names.ts` 유지) |
| `npm run lint` | **실패** — ESLint 설정 오류(`Converting circular structure to JSON`, `eslint.config.mjs`의 `FlatCompat`+`eslint-config-next` 16). 환경 문제 아님, 로컬에서도 같음(IMPROVEMENTS.md 기록) |
| 테스트 | 시도 안 함 — `package.json`에 test 스크립트·테스트 파일 없음 |
| DB 스크립트(`devreq.ts list` 등) | 시도 안 함 — 열쇠 없음 |

## ④ 사람이 옮겨 줘야 하는 것

1. **Supabase 열쇠 3개**(로컬 `.env.local`): 클라우드 환경변수로 입력. service role 키는 운영 DB 쓰기 권한이므로 **이 저장소 전용 개인 환경**에 둔다(공유 환경 금지).
2. 필요 시 `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`.
3. Supabase 프로젝트 ref(호스트 이름) — 제한 모드 환경을 만들 때.
4. 로컬에만 있던 파일: `.gitignore`가 빼는 것은 `.env*`·`.vercel`·`/site/.cache`·빌드 산출물뿐이라 소스·이미지는 모두 저장소에 있다. 다만 저장소 밖 로컬 폴더(컬러화 원본 등)에 두었던 자료가 있었는지는 **확인 필요**.
5. 로그인: `/admin` 관리자 로그인은 브라우저 Supabase Auth라 세션에서 쓰지 않는다. GitHub 푸시는 저장소 소유 계정 연결이 필요(CLOUD.md).

## ⑤ 클라우드에서 안 되는 것

- macOS 전용 `sips`(이미지 압축) — [portrait-colorize](portrait-colorize.md). 대체 도구 미정.
- `/admin` 화면에서의 사람 로그인·버튼 조작.
- 개발용 DB 없음 → 쓰기 스크립트는 곧바로 운영 사이트에 반영된다.
- 로컬 `~/.claude` 메모리·설정은 넘어오지 않는다.
