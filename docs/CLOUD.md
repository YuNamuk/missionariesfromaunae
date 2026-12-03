# 클라우드 세션 작업 안내

로컬 PC 없이 GitHub 저장소만으로 작업을 이어가기 위한 문서.

## 환경 설정 (사람이 한 번)

1. **GitHub 연결**: 이 저장소에 쓰기 권한이 있는 계정(저장소 소유 계정)으로 Claude에 연결한다. 다른 계정이면 푸시가 403으로 거부된다.
2. **환경변수**: 클라우드 환경 설정에 `.env` 형식으로 넣는다. 이름은 [.env.example](../.env.example) 참고.
   - 필수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - 작업에 따라: `ANTHROPIC_API_KEY`(번역), `GEMINI_API_KEY`(초상 컬러화·삽화)
   - 같은 환경을 쓰는 사람은 값을 볼 수 있으므로 환경을 공유하지 않는다.
3. **네트워크 허용 도메인**: `*.supabase.co`(필수), `server.arcgisonline.com`(지도 타일 점검), `*.wikimedia.org`·`archive.org`·`*.archive.org`(사진·사료 조사).

환경변수가 없어도 타입체크와 빌드는 통과한다(정적 시드로 동작). 단 devreq·번역·시드 스크립트는 쓸 수 없다.

## 자동으로 되는 것

`.claude/hooks/session-start.sh`가 의존성을 설치하고 빈 `.env.local`을 만든다. 그래서 `--env-file=.env.local`이 붙은 기존 명령을 그대로 쓸 수 있다.

## 배포

- `main`에 푸시·병합되면 Vercel이 곧바로 프로덕션에 배포한다.
- 빌드 전 `prebuild`가 DB의 번역을 `lib/i18n/overrides.ts`와 `lib/data/i18n-names.ts`로 내보낸다. 빌드 뒤 두 파일이 바뀌어 있으면 의도한 번역 변경인지 보고 커밋한다.
- 클라우드 DB 키는 **운영 DB**를 가리킨다. 별도 개발 DB는 없으므로 쓰기 스크립트는 곧바로 사이트에 반영된다.

## 데이터 흐름

`buildAtlasData()`(`components/map/atlas-data.ts`)가 `lib/data/*` 시드 위에 DB 값을 덮는다. DB에 닿지 못하면 시드만으로 동작한다. 관리자 저장은 `/api/admin/save`가 역할을 확인한 뒤 service role로 쓴다.

## 관리자 요청 처리

| 요청 | 확인 | 처리 후 |
|---|---|---|
| 개발 요청(`/admin`) | `npx tsx --env-file=.env.local scripts/devreq.ts list` | `… devreq.ts set <id> done "<요약>"` (막히면 `question`) |
| 사진 재작업(검수 탭) | `npx tsx --env-file=.env.local scripts/rework.ts list` | 사진 재생성·확인 후 `… rework.ts done "<key>"` |

## 로컬과 다른 점

- 이미지 압축에 쓰는 `sips`는 macOS 전용이다. 자세한 내용은 [portrait-colorize](portrait-colorize.md).
- 로컬의 개인 설정(`~/.claude`)과 메모리는 넘어오지 않는다. 다음 세션에 남길 내용은 이 저장소의 `docs/`나 `CLAUDE.md`에 적는다.
- 저장소가 **공개**다. 키, 이메일, 학생 정보, 비공개 문서 링크를 커밋하지 않는다.
