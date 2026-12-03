# 초상·갤러리 AI 컬러 복원

> 로컬 작업 메모를 2026-12-03에 옮긴 문서. 코드와 다르면 코드가 맞다.

흑백/세피아 초상을 **AI로 컬러·복원**해 사이트에서 토글로 보여주는 기능. 2026-06-29 구축·배포(commit a114a7b).

**생성 파이프라인** — `scripts/colorize.ts`
- 모델: `gemini-2.5-flash-image`(Google Gemini, 별명 Nano Banana). 텍스트 전용인 Anthropic으론 불가.
- 키: 환경변수 `GEMINI_API_KEY`(Google AI Studio https://aistudio.google.com/apikey, 결제연결 필요). 저장소에 커밋 금지.
- 호출: `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent?key=`, body에 `generationConfig.responseModalities:["IMAGE"]` + inline_data(base64 원본).
- 프롬프트는 **얼굴 정체성·이목구비 보존, 얼굴 새로 그리지 말 것** 보수적 지시(역사 인물 정확성).
- 출력 후 `sips -Z 560 -s formatOptions 66`로 압축 → `public/portraits/<id>-color.jpg`(평균 ~350KB). 원본은 보존.
- 사용: `npx tsx --env-file=.env.local scripts/colorize.ts <id>` 또는 `--all`(이미 있으면 skip). 일부는 `IMAGE_RECITATION`로 실패할 수 있어 재시도하면 통과(과금 안 됨).
- 새 인물 추가 시([person-add-pipeline](person-add-pipeline.md)) 이 스크립트로 컬러본 생성 후 매니페스트 재생성 필요.

**매니페스트** — `lib/data/colorized.ts`: `COLORIZED`(컬러본 있는 id Set, ls로 자동생성) + `colorSrc(src)`(원본경로→컬러경로). 31명 등록.

**전역 토글** — `components/color-mode.tsx`
- `ColorModeProvider`(app/layout.tsx에 마운트): localStorage `portrait-color` 동기화, 기본 OFF.
- `<Portrait id src toggle badge>`: 컬러본 있으면 전역 모드 따라 원본↔컬러 전환, `badge`=‘AI 복원’ 표기, `toggle`=카드별 🎨버튼. 상세·흐름·연구·인명사전에서 사용.
- `<ColorToggle>`: 지도 설정 패널의 전역 토글.
- 지도 마커: `personIcon(...colorPhoto)` 인자로 컬러 url 스왑. 관계망(network-graph)은 `colorSrc`로 href 스왑.
- 한 곳에서 켜면 사이트 전체 초상이 함께 컬러로 바뀜(설정·카드 어디서든). `Portrait`는 사진 바로 밑 [원본|컬러] 분절 컨트롤(사진별 override)·`block` 옵션(격자).

**프롬프트 누적 교훈(중요 — 저품질·역사 사진의 AI 복원 함정)**
- **성별/정체성 오인**: 저품질 하프톤은 여성을 남성으로 그릴 수 있음(서서평 사례) → `HINTS[id]`로 명시.
- **없는 물건 추가**: 담배·파이프·안경·모자 등 환각 → "원본에 없는 물건 추가 금지"(서경조 담배 사례).
- **색 오류**: 흰 한복을 청색으로 → 색 힌트(길선주).
- **조선 맥락 필수**: 둥근 챙 모자=**갓**, 의복=**한복/두루마기**(서양식 모자·정장으로 현대화 금지). 단 **한복 입은 서양 선교사는 실제 인종·얼굴 보존**(언더우드 Korean costume — 한국인처럼 그리지 말 것).
- 인물별 보강은 `colorize.ts`의 `HINTS` map.

**합성/테두리 원본 안정화(-bw)** — `colorize.ts --bw <id>`: 사진+글귀 합성·타원·치우침 원본을 인물만 크롭한 흑백 정돈본 `<id>-bw.jpg` 생성. `colorized.ts`의 `BW_FIXED`+`bwSrc`로 '원본' 보기에서 대체 표시. 이수정·davis·junkin. 컬러 생성 시 srcFor가 -bw를 우선 입력(이미 크롭·중앙정렬돼 결과 안정).

**관리자 사진 업로드 + AI 컬러(방법 A, Supabase Storage)** — 2026-06-29(940a1aa)
- 버킷 `portraits`(public, scripts/setup-storage.ts로 생성). 원본 `portraits/<id>.jpg`, 컬러 `portraits/<id>-color.jpg`.
- `/api/admin/upload-photo`(nodejs, 관리자 인증): 원본 업로드 + colorize=1이면 Gemini 컬러본 생성·업로드 → {url, colorUrl}.
- 관리자 선교사정보 사진 영역: 업로드 버튼 + 'AI 컬러 변환' 체크 + 원본/컬러 미리보기. upd("photo", 버킷URL) 후 '기본 정보 저장'.
- `colorSrc`가 Storage 버킷 URL(`/storage/v1/object/public/portraits/`)의 -color도 인식 → 공개 토글 동작.

**원본 사진 모음(갤러리)** — `lib/data/gallery.ts`(`GALLERY` map, `srcColor` 컬러본), 상세 페이지 `<GallerySection>`(전역 컬러 모드 연동), `id=gallery` 섹션탭.
- 수집: `scripts/gallery-fetch.ts`(Commons 카테고리 generator+imageinfo, PD/CC, 비초상 스킵 필터=묘비·동상·간행물·친족). 병합형(기존 srcColor 보존), CONFIG에 id→카테고리명.
- 컬러: `scripts/gallery-colorize.ts`. 2026-07-10부터 '복원+컬러화' 방향. 구도와 인물은 그대로 두고 추가·삭제·재구성은 금지(현재 프롬프트는 스크립트의 `SCENE_PROMPT`). 검수 `rework` 사유를 프롬프트에 주입하고 원본 풀해상도를 입력한다. `<id>-<n>-color.jpg`(긴 변 720·q62).
- 검수 인덱스 주의: 갤러리 entry 배열 인덱스 = 컬러 파일 번호. 큐레이션으로 배열이 바뀌면 gallery-colorize 재실행이 srcColor를 배열인덱스 기준으로 재기록한다.
- **⚠ 검수 필수**: 카테고리에 **친족·동명이인·기념물**이 섞임(아펜젤러=아들 헨리 다지 백발노년 혼재 → 본인 1장만 남김). 수집→사람 검수→컬러 순서, 자동화 말 것.

**클라우드(Linux) 주의**: 압축에 쓰는 `sips`는 macOS 전용이고 실패해도 조용히 넘어간다. 클라우드에서 생성했다면 커밋 전에 파일 크기를 확인하고 `sharp`(Next.js와 함께 설치됨) 등으로 같은 크기·품질로 줄인다. `illustrate*.ts`도 같다.
