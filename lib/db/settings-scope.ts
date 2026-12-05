// app_settings 공개 범위 — 한 곳에서 정한다.
// 공개(익명 읽기) 목록은 db/schema.sql 의 app_settings "public read" 정책과 같아야 한다. 한쪽을 고치면 다른 쪽도.
// 목록에 없는 키는 비공개가 기본(새 키를 공개하려면 여기와 정책에 함께 추가).

export const PUBLIC_SETTING_PREFIXES = ["i18n.", "content.", "column.", "interview.", "topic.", "term.", "meta."] as const;
export const PUBLIC_SETTING_KEYS = ["year_min", "year_max", "review"] as const;

export const isPublicSetting = (k: string) =>
  (PUBLIC_SETTING_KEYS as readonly string[]).includes(k) || PUBLIC_SETTING_PREFIXES.some((p) => k.startsWith(p));

/** 권한 명단(이메일 포함) — 전체 관리자에게만 내려주고, 전용 경로로만 쓴다. */
export const ROLE_SETTING_KEYS = ["roles", "admins", "role_names"] as const;

/** 범용 settings 저장으로 쓸 수 없는 키(각자 전용 경로가 있음: 사용자 관리·제안·로그인·방문 집계). */
export const RESERVED_SETTING_KEYS = [...ROLE_SETTING_KEYS, "proposals", "stats.daily"] as const;
export const isReservedSetting = (k: string) => (RESERVED_SETTING_KEYS as readonly string[]).includes(k);
