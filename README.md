# 조선 선교사 온라인 자료실 · Missionaries from Aunae

한국 초기 개신교 선교사들의 발자취를 **지도·인명사전·흐름·연표·심화 연구·가상 인터뷰**로 살펴보는
디지털 아카이브. 드리미학교 학생 탐구와 함께 만든다. 한국어·영어·몽골어.

운영: <https://missionaries-khaki.vercel.app>

## 스택
- **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind v4
- **Supabase / Postgres** — 관리자 수정값·번역·콘텐츠 오버레이, Auth, Storage(`portraits`)
- **Vercel** — `main` 푸시 = 프로덕션 배포, 함수 리전 서울(`icn1`)
- react-leaflet 지도

## 화면
| 경로 | 내용 |
|---|---|
| `/` | 지도(아틀라스) — 인물·장소·유적, 연도 슬라이더, 관계선. `/map`은 여기로 리다이렉트 |
| `/people`, `/timeline`, `/network`, `/history`, `/cemetery` | 같은 지도를 다른 초기 보기(인물·시대별·관계망·선교 연혁·선교묘역)로 연다 |
| `/people/[id]` | 인물 상세(요약·연표·관계·자료·출처) |
| `/dictionary` | 인명사전(카드·필터, 선교묘역 안장자 명단) |
| `/flow` | 선교의 흐름 |
| `/span` | 활동 연표 |
| `/research`, `/research/[id]`, `/research/story/[id]` | 주제별 통합 리포트, 학생 심화 컬럼 |
| `/interviews`, `/interviews/[id]` | AI 재현 가상 인터뷰 |
| `/story`, `/journey` | 들어가며, 우리의 여정 |
| `/admin` | 관리자(역할별 편집·번역·제안 승인·요청 큐) |

API: `/api/admin/{save,settings,me,redeploy,upload-photo}`(역할 확인), `/api/research/analyze`(power 이상), `/api/track`(방문 집계), `/api/ingest`(기본 꺼짐).

## 데이터
- 기본은 코드의 정적 데이터 `lib/data/*`(인물 59명 등). DB 없이도 사이트가 뜬다.
- DB는 그 위에 덮는 값이다(`people` 표 일부 컬럼 + `app_settings` 키-값). 진실 원천이 둘이라는 점이 이 저장소의 핵심 주의사항이다 — [CLAUDE.md](CLAUDE.md), [docs/CLOUD.md](docs/CLOUD.md) 「데이터 흐름」.

## 빠른 시작
```bash
npm install
npm run dev          # http://localhost:3000 (DB 키 없이도 동작)
```
새 환경(Supabase·Vercel) 구성은 **[SETUP.md](SETUP.md)**, 일상 작업 규칙은 **[CLAUDE.md](CLAUDE.md)**(= `AGENTS.md`), 개선 기록은 [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md).

## 디렉터리
```
app/                 화면·API 라우트
components/          헤더, 지도(map/*), 초상(color-mode), 인터뷰 플레이어 등
lib/data/            정적 데이터(인물·장소·연표·관계·자료·번역 이름)
lib/db/              Supabase 클라이언트, 공개 읽기 캐시(public-data), 공개 범위(settings-scope), 관리자 인증
lib/i18n/            다국어(ko/en/mn)
lib/crawler/         범용 수집기(기본 꺼짐, 유지 여부 결정 대기)
db/                  schema.sql, migrate-function.sql, migrations/(운영 빌드 자동 적용)
scripts/             시드·번역·내보내기·썸네일·컬러화·요청 큐 도구
docs/                작업별 문서(CLOUD, IMPROVEMENTS, 파이프라인들)
```
