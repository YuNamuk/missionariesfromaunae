# 다국어(한·영·몽) 구조

> 로컬 작업 메모를 2026-12-03에 옮긴 문서. 코드와 다르면 코드가 맞다.

목표: 서사가 영어·몽골어에서도 자연스럽게 읽히도록 한다.

**구조 결정(되돌리기 어려움)**: **쿠키 기반 화면 내 언어 토글**(URL 서브패스 `/en` 아님). 사용자가 SEO보다 단순·빠른 시작 선호. 본문은 서버 렌더라 서버가 로케일을 알아야 함.

**언어 3개**: ko(기본)·en·**mn(몽골어)**. mn은 2026-07월 첫째 주 드리미학교 방문 몽골 선생님 연수 계기로 추가(2026-06-30). UI·/story 몽골어는 **AI 1차 초안 → 방문 선생님이 원어민 검수** 전제(코드 주석·결과 보고에 명시). `LOCALE_NAME`·`LOCALE_SHORT`(한·EN·МН), 헤더 토글은 3진 분절 컨트롤. `pick(locale,{ko,en?,mn?})`(없으면 ko 폴백).

**핵심 파일(2026-06-30 1차 구축)**:
- `lib/i18n/locale.ts` — `Locale="ko"|"en"`, `LOCALE_COOKIE="locale"`, `DEFAULT_LOCALE="ko"`, `isLocale`, `pick(locale,ko,en)`(영어 비면 한국어 폴백).
- `lib/i18n/server.ts`(server-only) — `getLocale()` = cookies()에서 읽음. **이 함수를 쓰는 페이지만 동적 렌더로 전환**(블래스트 반경 최소화 — layout에서 cookies() 호출 금지! 그러면 전 라우트가 동적이 됨).
- `lib/i18n/ui.ts` — UI 골격 문자열 사전 `t(locale,key)`. 헤더 nav·둘러보기 카드 제목 등. 누락 키는 한국어 폴백.
- `components/locale-mode.tsx`(client) — `LocaleProvider`(서버가 정한 `initialLocale`로 시작. 클라이언트에서 언어를 추정하지 않는다 — 2026-12-03 하이드레이션 오류 #418 수정), `useLocale()`, `LocaleToggle`(쿠키 set + `router.refresh()`로 서버 본문 재렌더). color-mode.tsx와 같은 패턴이나 **쿠키**(서버가 읽어야 하므로 localStorage 아님).
- `app/layout.tsx` — `getLocale()`로 로케일을 정해 `<html lang>`과 `<LocaleProvider initialLocale>`에 넘긴다.
- `lib/i18n/server.ts` `getLocale()` — 쿠키 → 없으면 `Accept-Language`(`localeFromAcceptLanguage`: 선호 순서대로 처음 지원되는 언어, 없으면 ko). 첫 방문 언어 판정은 여기 한 곳뿐이다. 클라이언트(`navigator.language`)에서 따로 판정하면 Suspense 안의 헤더가 늦게 하이드레이션될 때 서버 HTML과 어긋난다.

**서사 본문 영어화 패턴(품질 핵심)**: 링크(`<Link>`)가 박힌 문단은 어순(SOV↔SVO) 때문에 문자열 치환 불가 → **로케일별 JSX 분기**(`{en ? <>…</> : <>…</>}`). 레이아웃·스타일은 공유, 텍스트만 분기. 단순 텍스트 블록(히어로·제목 등)은 `*_COPY_EN`(예: `STORY_COPY_EN` in `lib/data/page-copy.ts`) 기본값 + 관리자 오버레이(`mergeCopy`).

**완료**: UI 골격(헤더 nav·둘러보기·언어 토글) + `/story`(들어가며) 전체 서사 영어화. 빌드 통과, `/story`는 동적(ƒ). 스모크 테스트로 한/영 서버 렌더 확인.

**전면 다국어 콘텐츠 시스템(2026-06-30 구축·배포)** — 사용자: "모든 콘텐츠 다국어 전제, 우선 자동 반영 후 관리자에서 언어별 수정".
- **번역 오버레이**: app_settings `i18n.<locale>.<key>` — `person.<id>`(요약·서사·연표·관계·facts 등), `page.<page>`(카피), `voices`(학생목소리). 한국어가 원본, en/mn은 필드 단위로 덮고 비면 ko 폴백.
- **리졸버** `lib/i18n/content.ts`: `fetchPersonI18n`/`fetchAllPersonI18n`/`fetchPageI18n`/`fetchVoicesI18n` + `ov(ko, tr)`(빈값이면 ko).
- **자동 번역** `scripts/translate.ts`: Claude(sonnet-4-6) **tool-use(emit_translation)로 구조적 JSON 강제**(따옴표 이스케이프 문제 해결). 재개 가능(있으면 skip, --force). `--locale en,mn --kind people,pages,voices --id <id> --limit N`. ANTHROPIC_API_KEY 사용.
- **연결된 페이지**: `/story`(하드코딩 ko/en/mn), `/people/[id]`·`/journey`(오버레이+화면라벨, **force-dynamic**). 인물 페이지 generateStaticParams 제거(쿠키 동적).
- **관리자 언어별 편집**: /admin 선교사정보 '카드 글' 섹션에 언어 선택(한·EN·МН). en/mn은 `i18n.<lang>.person.<id>`로 저장(영상·링크는 ko 공통). 자동 번역본을 다듬는 자리.

**확장 완료(2026-06-30)** — 거의 전 페이지 다국어:
- `lib/i18n/labels.ts`: 시대·지역·교단·사역·나라·**분류(cat)·관계(rel)** 라벨 EN/MN, `tl(locale,type,key,ko)`.
- 장소명: `translate.ts` **places** kind → `i18n.<locale>.places`(`fetchPlacesI18n`). 주제: **topics** kind → `i18n.<locale>.topic.<id>`(`fetchAllTopicI18n`). (translate.ts 기본 kind: pages,places,topics,voices,people)
- 연결 페이지: /dictionary(로스터·facet·묘역·장소명, **필터는 ko org/role 유지·표시만 로케일**), 둘러보기 패널, /flow, /span, /research·/research/[id], **지도(atlas)**.
- **지도**: `buildAtlasData(locale)`가 인물명·소속·사역·요약·연표·장소명·cat·rel을 번역해 마커·카드에 반영. atlas.tsx 컨트롤바·필터·검색·목록·인물카드 주요 UI는 `useLocale`+T. 홈/렌즈 페이지 모두 `getLocale` 전달·force-dynamic. (atlas는 client 렌더라 curl 검증 불가 — 빌드/데이터로 확인)

**전 데이터 카테고리 번역 완료(2026-06-30 QA 스윕)** — 사용자가 페이지별로 미번역 데이터를 신고 → 모두 파이프라인화:
- translate.ts kind 전체: `pages,places,placedetail,relations,heritage,topics,voices,people`(refs/sources는 people 번들에 포함). resolver는 lib/i18n/content.ts(fetchAllPersonI18n/fetchPlacesI18n/fetchPlaceDetailI18n/fetchRelationsI18n/fetchAllHeritageI18n/fetchAllTopicI18n/fetchVoicesI18n).
- 라벨 사전 lib/i18n/labels.ts `tl()`: era/region/denom/role/country/cat/rel/htype/htregion.
- **관계**: 유형 라벨(tl rel)·상대명(person i18n)·사역·설명(relations) — /people·/flow·/research·atlas.
- **유적(heritage)**: 이름·도시·권역·소개·유네스코 — atlas는 AtlasData.heritage로 전달, /research 직접. type=htype, 권역 그룹=htregion.
- **장소 상세(placedetail)**: 요약·기관(sub)·묘역 안내문(BURIED_TOTAL)·추가 안장자(BURIED_EXTRA role/note) — atlas는 AtlasData.placeDetail로 전달.
- **둘러보기 패널(클라 헤더)**: 서버 fetch 불가 → **정적 색인** `scripts/export-names.ts` → `lib/data/i18n-names.ts`(`localName(locale,type,id,ko)`). ⚠ **번역 적재 후 반드시 export-names 재실행 + 재배포**해야 헤더 목록 이름 반영.
- UI 잔여: map-settings(설정 패널)·MapControls 줌툴팁·atlas-loader 로딩·section-tabs aria·SkipLink·color-mode(원본/컬러·AI 복원)·gallery·cite-box 전부 useLocale+T. 페이지 metadata는 generateMetadata로 로케일화(탭 제목).
- **관리자 '번역 관리' 탭**(/admin, 파워 이상): 언어(en/mn)×카테고리로 한국어 원문↔번역 대조 편집.
  - **콘텐츠(즉시 반영, force-dynamic)**: 선교사(이름·요약·이야기)·유적지·관계 설명·학생 목소리·주제연구·페이지 글 → i18n.<locale>.* 저장.
  - **UI 사전(코드, export 필요)**: 메뉴·버튼(ui.ts)·분류 라벨(labels.ts) → app_settings i18n.<locale>.ui / .label 저장. t()/tl()는 `lib/i18n/overrides.ts`(정적)를 우선 적용. **저장 후 `scripts/export-ui.ts` 실행 → 빌드·배포해야 반영**(클라 전역이라). 탭에 안내 표시.
  - ⚠ 이름(인물·유적) 수정 시 둘러보기 헤더 반영엔 `scripts/export-names.ts` 재실행 필요(본문은 즉시).
  - **3층 구조**: ①콘텐츠(DB·즉시) ②UI 사전(키 있음·overrides 정적 export) ③인라인 T() 문구(키 없음·미DB화, 코드 수정 필요 — 사용자와 합의로 범위 제외). 인라인까지 검수하려면 키 추출 대규모 리팩터 필요.

**번역 반영 자동화(2026-06-30 완성)**:
- **prebuild**(package.json `prebuild: npm run i18n:export || true`): 빌드마다 `scripts/export-ui.ts`+`scripts/export-names.ts`가 DB의 UI/라벨/이름 번역을 정적 파일(overrides.ts·i18n-names.ts)로 자동 재생성. env 없거나 실패 시 안전 건너뜀(기존 파일 유지). **수동 export 불필요**.
- **GitHub 연결**: 2026-06-30 사용자가 Vercel↔GitHub 연결. repo=`YuNamuk/missionariesfromaunae`, 로컬 remote `origin` 설정·main 푸시 완료. **이제 배포는 `git push origin main`** → Vercel 자동 빌드(prebuild 포함). (vercel --prod도 가능하나 git push가 정식)
- **재배포 버튼**: /admin 번역 관리 상단 '사이트에 적용(재배포)'(super) → `/api/admin/redeploy` → `VERCEL_DEPLOY_HOOK_URL`(Vercel env, Deploy Hook `admin-redeploy`/main) 호출 → 리빌드 → prebuild가 DB 번역 반영. 메뉴·라벨·이름 수정 후 이 버튼이면 끝.
- **미적용**: page metadata 타이틀/설명(브라우저 탭, 선택), `<html lang>`은 서버에서 정함(위 getLocale), network-graph(미사용). 품질: 영어 다듬음, **몽골어 자동 1차(원어민 검수 권장)** → /admin 언어별 편집으로 교정.

## 인용(1차 자료) 표시 규칙 (2026-12-03)
- 데이터: `quote.text`는 그 언어로 옮긴 인용, `quote.source`는 원문이 외국어면 `"원문" — 출처` 형식.
- 표시는 `localQuote()`(lib/i18n/content.ts) 한 곳에서 정한다. 영어는 영어 원문을 인용으로 쓰고 출처 줄엔 출처만(역번역 문장을 그 사람의 말로 싣지 않는다). 다른 언어는 번역 + 원문·출처.
- 번역 결과의 `quote`가 객체가 아니면 `translate.ts`가 실패로 처리한다(문자열로 저장되면 빈 인용이 된다).

## 번역 데이터 점검 (2026-12-05)
- 번역을 넣거나 고친 뒤 `npx tsx --env-file=.env.local scripts/i18n-lint.ts`로 한글 섞임·라틴/키릴 혼용·en↔mn 누락·값 모양을 점검한다(0건이면 종료코드 0).
- 몽골어 지명 표기는 지도 라벨(`i18n.mn.places`)을 기준으로 한다: Сөүл, Пусан, Тэгү, Гванжү, Жонжү, Гонжү, Жэжү, Пхеньян, Сунчхон, Ганхва, Инчон, Жинжү, Сончон(선천). 제중원 = Жэжүнвон.
- 권역: Сөүл · Кёнги / Инчон · Ганхва / Чхунчхон / Хонам / Ённам / Гванбук · Сөбук (Хойд Солонгос) / Жэжү. 영어 관북·서북 = `Gwanbuk · Northwest (North Korea)`.
- 기계 점검은 문체·문법·인명 음역의 정확성을 잡지 못한다. 몽골어는 원어민 검수가 남아 있다.

