import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/db/supabase";
import { authRole } from "@/lib/db/admin-auth";
import { ROLE_SETTING_KEYS } from "@/lib/db/settings-scope";

export const dynamic = "force-dynamic";

/**
 * 관리자 화면용 app_settings 전체 조회. 비공개 키(명단·제안·운영 큐·방문 집계)는
 * 익명 읽기 정책에서 빠져 있으므로 여기서 역할을 확인한 뒤 service 클라이언트로 읽는다.
 * 권한 명단(이메일)은 전체 관리자에게만.
 */
export async function GET(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const db = getServiceSupabase();
  const { role } = await authRole(db, token);
  if (!role) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await db.from("app_settings").select("key,value");
  if (error) return NextResponse.json({ error: "설정을 읽지 못했습니다." }, { status: 500 });

  const hidden: readonly string[] = role === "super" ? [] : ROLE_SETTING_KEYS;
  const settings: Record<string, unknown> = {};
  for (const r of (data ?? []) as { key: string; value: unknown }[]) {
    if (!hidden.includes(r.key)) settings[r.key] = r.value;
  }
  return NextResponse.json({ settings }, { headers: { "cache-control": "no-store" } });
}
