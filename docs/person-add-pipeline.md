# 인물 추가 표준 절차

> 로컬 작업 메모를 2026-12-03에 옮긴 문서. 코드와 다르면 코드가 맞다.

사용자 지시(2026-06-28): **인물을 추가하면 그에 맞춰 일괄적으로** 다음을 진행한다. [README](../README.md) · [apocryphal-quotes](apocryphal-quotes.md) 참고.

**데이터 추가(핵심):** `lib/data/extra.ts` — EXTRA_PEOPLE(P() 헬퍼), 새 거점이면 EXTRA_PLACES + EXTRA_GEO[id]=[lat,lng](좌표는 GEO에서 옴), EXTRA_REL(관계). `meta.ts` FEATURED(대표 노출). 인물 수 변경은 `npm run health`로 확인.

**보강 6종(모두 검증·날조 금지, 불확실하면 비움):**
1. **사진** — 검증된 자유 라이선스만(Wikimedia Commons Special:FilePath / archive.org PD). Commons API(imageinfo)로 존재·MIME·라이선스 확인. 20세기 사망 인물은 PD 아닌 경우 많음 → 없으면 비움(글리프 표시). `lib/data/photos.ts`.
2. **관계도** — 문서화된 관계만 EXTRA_REL에 추가(타입: influence/prepare/partner/mentor/family/succeed). 시기·인물 불일치(예: 이미 사망한 인물과의 직접 관계)는 만들지 않음.
3. **영상** — 실재하는 YouTube만(에이전트가 ID 환각 가능 → oEmbed/HTTP로 존재 검증 후 반영). `lib/data/profiles.ts` VIDEOS = {url,title,source}.
4. **삶의 여정 서사** — 6문단 잔잔한 한국어 산문(기존 STORIES 톤). 사실기반, 불확실은 '~로 전해진다' hedge, 인용·일화 날조 금지. `lib/data/stories.ts` STORIES = Record<id,string[]>.
5. **링크/참고출처** — 검증 200 URL만. `lib/data/profiles.ts` REFS = [{title,url,publisher?}]. 인용(에피그래프)은 QUOTES(1차 자료 검증).
6. 빌드(`npm run build`)·`npm run health`·커밋·푸시(배포는 [CLOUD.md](CLOUD.md) 참고).

**발굴 도구(2026-06-30):** `scripts/wikidata-ingest.ts` — Wikidata SPARQL로 양화진 외국인선교사묘원(P119=Q8048577) 안장자를 발굴해 기존 인물 중복 제외 후 `app_settings.wd_candidates`에 적재(자동 반영 아님). /admin 검수 탭 'Wikidata 수집 후보'에서 검토·제외. **한계**: Wikidata엔 양화진 외 선교 묘원 항목이 없고 직업/역사적 국가코드 태깅이 부실해, 발굴은 양화진 안장 저명 인물 위주(대부분 이미 수록). 실질 확장은 『내한선교사사전』(한국기독교역사연구소) 등 권위 문헌 기반 큐레이션으로 이 절차를 따라 추가.

**검증 팁:** Wikimedia 핫링크 배치 테스트는 429(레이트리밋) 나니 Commons API 일괄 조회 사용. 봇 차단(namu 000)은 깨짐 아님. http→https, 죽은 링크 제거.

**초상 미확보 인물 발굴(2026-06-30 경험):** 덜 유명한 선교사는 Commons/Wikidata(P18)/한국어위키 인포박스에 자유 초상이 **거의 없음**(이름 검색은 무덤·동명이인·무관 이미지 오탐 다수 → 반드시 생몰년/설명으로 식별). 실효 경로 = **1929년 이전 PD 저서의 권두 초상 추출**: ① archive.org advancedsearch로 본인 자저/선교보고서 찾기(자서전류가 권두 초상 확률 높음) → ② `/download/<id>/page/n<N>_medium.jpg`로 앞쪽 leaf 훑어 도판 위치 찾기(파일 크기 큰 leaf가 사진) → ③ 고해상은 IIIF `https://iiif.archive.org/iiif/<id>$<idx>/full/full/0/default.jpg`(인덱스가 page/nN과 어긋나니 ±1~3 탐색) → ④ PIL로 인물만 크롭(`pip3 install Pillow`, 맥엔 sips만 있어 오프셋 크롭 불가) → ⑤ `colorize.ts`로 하프톤 정리·배경 중립화(복원 프롬프트가 하프톤 인쇄본에 특히 효과적). 성공례: 펜윅(『The Church of Christ in Corea』 1911 권두 'Mr. Fenwick and Pastor Sen'에서 좌측 본인 크롭). 1911 간행물 내 사진은 PD. 못 찾으면 글리프 유지 + /admin 업로드(AI 컬러)로 위임이 사용자 방침.
