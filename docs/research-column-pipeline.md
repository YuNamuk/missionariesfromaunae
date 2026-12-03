# 주제연구 심화 컬럼 제작

> 로컬 작업 메모를 2026-12-03에 옮긴 문서. 코드와 다르면 코드가 맞다.

사용자 지시(2026-07-01): 학생들의 구글 문서(탭별 선교사 심층 연구·가상 인터뷰)를 이어받아, **주제연구의 '심화 컬럼'**(심화 서사 + 가상 인터뷰 + 캐릭터 시트 + 삽화)으로 구성한다. [person-add-pipeline](person-add-pipeline.md) · [portrait-colorize](portrait-colorize.md) · [i18n-bilingual](i18n-bilingual.md) 참고.

**원자료:** 학생별 구글 문서(비공개 Google Drive, 탭별 심층 연구·가상 인터뷰). 문서 위치와 학생-인물 대응표는 공개 저장소에 두지 않으므로 사용자에게 확인한다.

**사이트 구현:** `lib/data/columns.ts`(RESEARCH_COLUMNS: personId·hero·sheet·lead·sections[{heading,paragraphs,image?}]·interview[{q,a}]·sources) + 라우트 `app/research/story/[id]/page.tsx`(캐릭터시트=Portrait 컬러토글+facts, 이미지 종류 배지). `/research` 목록에 '심화 이야기' 카드, 인물 상세(app/people/[id])에 `columnForPerson` 콜아웃.

**원칙(무날조):** ① 사실 골격은 학생 글을 통설·사료와 대조해 **정정**(유진벨 사례 정정: 입국 1895·목포 첫예배 1898.5.15·광주 1904.12.25·아펜젤러 별세 1902·샬롯=한국명 인사례=린튼과 결혼; 학생 오타 1885·을미사변 '1985' 등). ② 가상 인터뷰는 **'학생 창작(재구성)·실제 발언 아님'** 라벨 + 학생 크레딧. ③ 이미지: **실제 초상/기록 사진/AI 일러스트** 배지로 구분. 초상은 실제 사진+컬러본, 삽화는 `scripts/illustrate.ts`(텍스트→gemini-2.5-flash-image, **수채/과슈 회화체**로 사진 오인 방지, 실존 인물 얼굴은 원경·뒷모습으로만). 결과는 `public/research-img/`.

**첫 파일럿(배포 9310318→확장 781e453):** 유진 벨(배유지) `eugenebell-honam`. 학생 제출 초상으로 사이트 초상 확보·컬러화. 22개 섹션으로 확장.

**인페이지 편집(배포 4ce66c9):** 컬럼을 코드+DB 오버레이로. `lib/db/columns.ts`(fetchColumn/fetchAllColumns/fetchColumnForPerson, app_settings `column.<id>`에 ResearchColumn 전체 JSON) · `components/column-editor.tsx`(로그인 관리자 우하단 '✎ 편집' → 구조화 폼: 제목·부제·작성자·도입·캐릭터시트·hero·섹션 문단/삽화·인터뷰·출처, 추가/삭제/순서). save API에 `column.*` 제안가능키 추가 → 파워+ 즉시·콘텐츠 관리자 제안. 인물 상세(app/people/[id])는 `fetchColumnForPerson`로 콜아웃.

**8명 일괄(배포 c2003c6):** 남은 학생 전원을 Workflow(8 병렬 에이전트)로 집필. 각 12~17섹션·인터뷰10·삽화6~7. 파이프라인: 에이전트가 임시 폴더의 `col-<pid>.json`(ResearchColumn) 작성 + 삽화 사양 반환 → `scripts/assemble-columns.ts`가 `lib/data/columns.generated.json` 생성(columns.ts가 import 병합) → 워크플로 결과파일 `tasks/<id>.output`의 `.result[].illustrations`에서 사양 추출 → `scripts/illustrate-batch.ts`(specs JSON)로 삽화 생성. **주의**: 삽화는 크게 나오니 `sips -Z 980 -s format jpeg -s formatOptions 66 f --out f`로 압축(초기 배치가 압축 누락돼 85M→13M 재압축한 사례). 나머지 학생 확장 시 이 파이프라인 재사용.
