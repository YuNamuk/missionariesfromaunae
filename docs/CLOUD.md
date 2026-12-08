# 클라우드 세션 작업 안내

로컬 PC 없이 GitHub 저장소만으로 작업을 이어가기 위한 문서.

## 환경 설정 (사람이 한 번)

1. **GitHub 연결**: 이 저장소에 쓰기 권한이 있는 계정(저장소 소유 계정)으로 Claude에 연결한다. 다른 계정이면 푸시가 403으로 거부된다.
2. **환경변수**: 클라우드 환경 설정에 `.env` 형식으로 넣는다. 이름은 [.env.example](../.env.example) 참고.
   - 필수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - 작업에 따라: `ANTHROPIC_API_KEY`(번역), `GEMINI_API_KEY`(초상 컬러화·삽화)
   - 같은 환경을 쓰는 사람은 값을 볼 수 있으므로 환경을 공유하지 않는다.
3. **네트워크 허용 도메인**: 클라우드 환경 허용 목록은 와일드카드를 받지 않으므로 정확한 호스트를 넣는다.
   - 필수: 프로젝트 Supabase 호스트(`<프로젝트ref>.supabase.co`, `NEXT_PUBLIC_SUPABASE_URL`의 호스트)
   - 배포 점검: `missionaries-khaki.vercel.app`
   - 작업에 따라: `server.arcgisonline.com`(지도 타일 점검), `commons.wikimedia.org`·`upload.wikimedia.org`·`archive.org`(사진·사료 조사)
   - 2026-12-03 기준 Missionaries 환경에는 Supabase·배포 호스트 두 개가 등록돼 있다.

환경변수가 없어도 타입체크와 빌드는 통과한다(정적 시드로 동작). 단 devreq·번역·시드 스크립트는 쓸 수 없다.

## 자동으로 되는 것

`.claude/hooks/session-start.sh`가 의존성을 설치하고 빈 `.env.local`을 만든다. 그래서 `--env-file=.env.local`이 붙은 기존 명령을 그대로 쓸 수 있다.

같은 훅이 `NODE_USE_ENV_PROXY=1`을 세션 환경에 넣는다. Node 내장 fetch(supabase-js)는 이 값이 없으면 클라우드 프록시를 쓰지 않아 DB 호출이 `fetch failed`로 실패한다. 이 변수는 클라우드 환경 설정에서 지정할 수 없다(예약된 이름). 훅이 돌지 않은 셸이면 명령 앞에 직접 붙인다.

```bash
NODE_USE_ENV_PROXY=1 npm run build
```

## 배포

- `main`에 푸시·병합되면 Vercel이 곧바로 프로덕션에 배포한다.
- 자동 배포 절차(CLAUDE.md 5번): ① 작업 브랜치에서 `npx tsc --noEmit`·`npm run build` 통과 ② 브랜치 푸시 → 커밋 상태 Vercel `success`(Preview) ③ `git fetch origin main` 후 `main`이 작업 브랜치의 조상인지 확인 → `git push origin HEAD:main` ④ Production 배포 `success` 확인 ⑤ Playwright로 주요 경로 200·페이지 오류 0 확인 ⑥ 결과를 보고한다. ③에서 갈라져 있으면 병합하지 말고 보고한다.
- 빌드 전 `prebuild`가 DB의 번역을 `lib/i18n/overrides.ts`와 `lib/data/i18n-names.ts`로 내보낸다. 빌드 뒤 두 파일이 바뀌어 있으면 의도한 번역 변경인지 보고 커밋한다. DB에 닿지 못하면 내보내기는 오류를 출력하고 기존 파일을 그대로 둔다(2026-12-03 수정 전에는 빈 파일로 덮어썼다).
- 배포 확인: `gh api repos/yunamuk/missionariesfromaunae/commits/<sha>/status`가 Vercel `success`인지 본다. 브랜치 푸시는 Preview, `main`은 Production 배포가 된다. 그다음 운영 주소의 주요 경로(`/`, `/people`, `/people/<id>`, `/cemetery`, `/timeline`, `/interviews`, `/research`, `/sitemap.xml`)가 200인지 확인한다.
- 이 컨테이너에서 운영 주소로 요청을 여러 번 보내면 Vercel 봇 방어가 `curl`을 막는다(403, 응답 헤더 `x-vercel-mitigated: challenge`). 사이트 장애가 아니다. 경로 점검은 Playwright 브라우저로 하고, 요청 수를 줄인다.
- 클라우드 DB 키는 **운영 DB**를 가리킨다. 별도 개발 DB는 없으므로 쓰기 스크립트는 곧바로 사이트에 반영된다.

## 데이터 흐름

`buildAtlasData()`(`components/map/atlas-data.ts`)가 `lib/data/*` 시드 위에 DB 값을 덮는다. DB에 닿지 못하면 시드만으로 동작한다. 관리자 저장은 `/api/admin/save`가 역할을 확인한 뒤 service role로 쓴다.

- **공개 페이지의 DB 읽기는 `lib/db/public-data.ts` 한 곳**을 거친다(키 하나·접두사 묶음·people 오버레이 단위로 Next 데이터 캐시, 5분). 새 공개 조회를 만들 때 `getSupabase()`로 직접 읽지 말고 여기 함수(`readPublicSetting`·`readPublicPrefix`·`readPublicPeople`)를 쓴다.
- **작게 보이는 로컬 이미지는 `thumb(src)`**(`lib/thumbs.ts`)로 감싼다 → 빌드 때 만든 `public/thumbs/<폴더>/<이름>.webp`(`scripts/make-thumbs.mjs`, prebuild·predev 자동, git 제외). 대상은 `public/{portraits,research-img,heritage}`의 jpg/png뿐이고 원격 URL은 그대로 통과. 새 폴더를 쓰려면 두 파일의 폴더 목록을 함께 고친다. `next/image`는 쓰지 않는다(Vercel Hobby 이미지 변환 월 한도).
- 관리자 저장은 캐시를 즉시 비운다(`revalidateTag("public-data")`). **스크립트로 DB를 직접 고치면 최대 5분 뒤** 사이트에 보인다. 바로 보려면 관리자 화면에서 아무 항목이나 저장하거나 재배포한다.
- 캐시 읽기는 Vercel 사용량(8KB 단위, Hobby 월 한도 초과 시 그 달 캐시 정지)에 잡힌다. 페이지당 한국어 1~7단위, 영어·몽골어 26~38단위(인물 번역 전체 약 200KB를 읽는 페이지). 큰 묶음을 새로 읽게 하는 변경은 이 수치를 다시 잰다.
- 함수 리전은 서울 `icn1`(`vercel.json`). 사용자(한국·몽골)와 DB(Supabase, SETUP.md의 서울 권장 — 실측 왕복으로 미국 밖 추정)에 가깝다. Hobby는 리전 하나만 가능.

## 관리자 요청 처리

| 요청 | 확인 | 처리 후 |
|---|---|---|
| 개발 요청(`/admin`) | `npx tsx --env-file=.env.local scripts/devreq.ts list` | `… devreq.ts set <id> done "<요약>"` (막히면 `question`) |
| 사진 재작업(검수 탭) | `npx tsx --env-file=.env.local scripts/rework.ts list` | 사진 재생성·확인 후 `… rework.ts done "<key>"` |

## 로컬과 다른 점

- 이미지 압축에 쓰는 `sips`는 macOS 전용이다. 자세한 내용은 [portrait-colorize](portrait-colorize.md).
- 로컬의 개인 설정(`~/.claude`)과 메모리는 넘어오지 않는다. 다음 세션에 남길 내용은 이 저장소의 `docs/`나 `CLAUDE.md`에 적는다.
- 저장소가 **공개**다. 키, 이메일, 학생 정보, 비공개 문서 링크를 커밋하지 않는다.

## DB 바꾸기 — SQL 자동 적용 (2026-12-08)

관리자: 「Missionaries(cloud)에서 SQL 실행할 경우 **자동으로 반영되도록** 길을 만들어 두고」.

- **SQL 은 `db/migrations/YYYY-MM-DD-이름.sql` 파일로 적어 main 에 올린다.** 운영 빌드의 `prebuild` 가
  `scripts/db-migrate.mjs --build` 로 **아직 안 돌린 파일만** 적용한다. 대시보드 SQL Editor 에 붙여 넣지 않는다.
- 지금 바로 돌리려면(배포 전 확인 등): `NODE_USE_ENV_PROXY=1 npm run db:migrate` — 세션에 이미 있는
  `SUPABASE_SERVICE_ROLE_KEY` 로 돈다. 새 열쇠는 필요 없다. `--dry` 는 목록만.
- 길의 몸통은 DB 함수 `public.apply_migration`(정의 `db/migrate-function.sql`) — **서비스 열쇠로만** 부를 수 있고,
  적용 기록은 `public._migrations`(이름·체크섬).
- ⚠ Preview(가지) 빌드는 적용하지 않는다 — 가지의 SQL 이 운영 DB 를 바꾸면 안 된다.
- ⚠ 이미 적용한 파일을 고치면 막힌다 — 고칠 것은 새 파일로.
- ⚠ 지우는 SQL(drop table·truncate·delete from 등)은 함수가 막는다. CLAUDE.md 3번대로 계획을 보고하고
  **승인을 받은 뒤** 파일 이름 끝을 `.approved.sql` 로 한다.
- ⚠ 적용이 실패하면 운영 빌드가 멈춘다(라이브는 그대로) — DB 가 안 바뀐 채 그것을 믿는 코드가 나가지 않게.
