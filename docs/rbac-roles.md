# 관리자 역할(RBAC)

> 로컬 작업 메모를 2026-12-03에 옮긴 문서. 코드와 다르면 코드가 맞다.

사용자 지시(2026-06-30): 관리자/학생 콘텐츠 기능을 역할 기반으로. 최종 관리자는 코어+사용자등록만, 콘텐츠 관리는 학생 참여.

**역할 4단계**(라벨 확정): 전체 관리자(super) > 파워 콘텐츠 관리자(power) > 콘텐츠 관리자(content, 학생) > 일반 비로그인.
- super: 코어 설정(연도·용어)·사용자 관리만.
- power: 검수 없이 즉시 콘텐츠 수정 + 제안 승인/반려.
- content(학생): 수정·추가·삭제는 **제안(pending)**으로 적재 → 교사 승인 후 반영.
- 학생 등록 = 이메일 일괄 복붙(전체 관리자가 사용자 관리 탭에서). 학생 글 올리기는 제출 페이지+검수(추후 단계).

**1단계 완료(2026-06-30, 배포됨)**:
- `lib/data/roles.ts` — `Role`, `ROLE_LABEL`, `ROLE_RANK`, `atLeast`, `resolveRole(email,roles,admins,envAdmin)`(roles맵→레거시admins/ADMIN_EMAIL super 폴백, 잠김 방지), `parseEmails`(공백·쉼표·세미콜론·줄바꿈 구분 추출·중복제거).
- `lib/db/admin-auth.ts`(server-only) — `authRole(db,token)`: Bearer 검증 + app_settings(roles/admins) 읽어 역할 판정. 모든 관리자 API 신뢰 경계.
- `app/api/admin/me/route.ts` — 호출자 역할 반환(GET). /admin UI 게이팅용(실제 권한은 서버 강제).
- `app/api/admin/save/route.ts` — 역할 게이팅: kind `roles`/`admins`=super, 콘텐츠(person/settings)=power+, 코어키(year_min/max·term.*)=super. content 역할의 저장은 2단계부터 제안으로 적재.
- `app/admin/page.tsx` — `myRole` 로드(/api/admin/me), 역할별 탭 노출(`TABS_BY_ROLE`), 권한없음 화면, "관리자 계정"→**사용자 관리** 탭(이메일 일괄등록·역할변경·삭제, 본인 super 고정).

**저장소**: `app_settings.roles` = `{이메일:Role}`(신설). 레거시 `app_settings.admins`(string[])는 super로 하위호환 유지.

**2단계 완료(2026-06-30)**: 제안·승인 워크플로(`app_settings.proposals`=Proposal[], content 저장→제안, 검수 탭에 제안 승인/반려, 승인 시 applyChange 공통 경로로 반영).

**다음 단계(미착수)**: 3단계 신규 선교사 등록(insert)·학생 목소리 오버레이([person-add-pipeline](person-add-pipeline.md)·voices.ts→app_settings). 4단계 학생 제출 페이지.
