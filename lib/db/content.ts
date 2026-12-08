import "server-only";
import { readPublicPeople, readPublicPrefix, readPublicSetting } from "./public-data";

export interface PersonDbOverride {
  name?: string;
  name_en?: string;
  life?: string;
  org?: string;
  role?: string;
  summary?: string;
  photo?: string | null;
  wiki?: string | null;
  burial_place_id?: string | null;
  active_periods?: [number, number][];
}

export interface ContentOverlay {
  yearMin?: number;
  yearMax?: number;
  terms: Record<string, string>;
  people: Record<string, PersonDbOverride>;
  /** 관리자 대표(featured) 토글 오버라이드: id→true(대표)/false(검색전용). 코드 FEATURED 위에 덮어씀. */
  featured: Record<string, boolean>;
}

/**
 * Reads admin-editable content from Supabase (public read). Returns null when
 * the DB isn't configured or unreachable, so the app falls back to static data.
 */
export async function fetchOverlay(): Promise<ContentOverlay | null> {
  // 필요한 키만 읽는다(lib/db/public-data.ts 캐시). people 조회가 실패하면 전체를 정적 시드로.
  const [people, yearMin, yearMax, terms, featured] = await Promise.all([
    readPublicPeople(),
    readPublicSetting<unknown>("year_min"),
    readPublicSetting<unknown>("year_max"),
    readPublicPrefix("term."),
    readPublicSetting<unknown>("meta.featured"),
  ]);
  if (!people) return null;
  const overlay: ContentOverlay = { terms: {}, people: {}, featured: {} };
  if (yearMin !== null) overlay.yearMin = Number(yearMin);
  if (yearMax !== null) overlay.yearMax = Number(yearMax);
  for (const [k, v] of terms) overlay.terms[k] = String(v);
  if (featured && typeof featured === "object") {
    for (const [id, on] of Object.entries(featured as Record<string, unknown>)) overlay.featured[id] = !!on;
  }
  for (const p of people) overlay.people[(p as { id: string }).id] = p as PersonDbOverride;
  return overlay;
}
