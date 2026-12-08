import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getSupabase } from "./supabase";

// 공개 페이지가 읽는 DB 데이터의 단일 조회 경로 — 조회 단위(키 하나 / 접두사 묶음 / people 오버레이)마다
// Next 데이터 캐시에 둔다. 페이지마다 Supabase를 여러 번 왕복하던 것을 캐시 적중 시 0번으로. (IMPROVEMENTS E8)
//  · 단위를 잘게 두는 이유: Vercel은 캐시 읽기를 8KB 단위로 세고 Hobby는 월 한도를 넘으면 캐시가 멈춘다.
//    공개 설정 전체(약 0.7MB)를 한 덩어리로 읽으면 페이지당 약 86단위 → 페이지가 쓰는 것만 읽는다.
//  · 무효화: 관리자 저장(/api/admin/save)이 revalidateTag(PUBLIC_DATA_TAG)로 즉시 만료.
//  · 스크립트가 DB를 직접 고친 경우(번역 등)는 최대 REVALIDATE_SEC 뒤 반영.
//  · 조회 실패는 캐시하지 않는다(throw) — 호출부는 null/빈 값으로 정적 시드에 폴백.
export const PUBLIC_DATA_TAG = "public-data";
const REVALIDATE_SEC = 300;
const OPTS = { tags: [PUBLIC_DATA_TAG], revalidate: REVALIDATE_SEC };

const PEOPLE_OVERLAY_COLS = "id,name,name_en,life,org,role,summary,photo,wiki,burial_place_id,active_periods";

const loadKey = unstable_cache(
  async (key: string): Promise<{ v: unknown } | null> => {
    const db = getSupabase();
    if (!db) return null;
    const { data, error } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
    if (error) throw error;
    return { v: data?.value ?? null };
  },
  ["public-setting-v1"],
  OPTS,
);

const loadPrefix = unstable_cache(
  async (prefix: string): Promise<[string, unknown][] | null> => {
    const db = getSupabase();
    if (!db) return null;
    const { data, error } = await db.from("app_settings").select("key,value").like("key", `${prefix}%`);
    if (error) throw error;
    return ((data ?? []) as { key: string; value: unknown }[])
      .filter((r) => r.key.startsWith(prefix))
      .map((r) => [r.key.slice(prefix.length), r.value]);
  },
  ["public-prefix-v1"],
  OPTS,
);

const loadPeople = unstable_cache(
  async (): Promise<Record<string, unknown>[] | null> => {
    const db = getSupabase();
    if (!db) return null;
    const { data, error } = await db.from("people").select(PEOPLE_OVERLAY_COLS);
    if (error) throw error;
    return (data ?? []) as Record<string, unknown>[];
  },
  ["public-people-v1"],
  OPTS,
);

/** 단일 키 값(없거나 실패면 null). 한 요청 안에서는 한 번만 꺼낸다. */
export const readPublicSetting = cache(async <T,>(key: string): Promise<T | null> => {
  try {
    return ((await loadKey(key))?.v ?? null) as T | null;
  } catch {
    return null;
  }
}) as <T>(key: string) => Promise<T | null>;

/** 접두사로 시작하는 키들 → [접두사 뒤 나머지, 값]. 실패면 빈 배열. */
export const readPublicPrefix = cache(async (prefix: string): Promise<[string, unknown][]> => {
  try {
    return (await loadPrefix(prefix)) ?? [];
  } catch {
    return [];
  }
});

/** people 테이블의 관리자 편집 컬럼. DB 미설정·실패면 null(정적 시드 사용). */
export const readPublicPeople = cache(async (): Promise<Record<string, unknown>[] | null> => {
  try {
    return await loadPeople();
  } catch {
    return null;
  }
});
