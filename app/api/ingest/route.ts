import { NextResponse } from "next/server";
import { z } from "zod";
import { ingestUrl } from "@/lib/crawler/pipeline";

const Body = z.object({
  urls: z.array(z.string().url()).min(1).max(20),
});

/**
 * POST /api/ingest  { urls: string[] }
 * INGEST_TOKEN 헤더가 있어야만 동작한다. 환경변수가 없으면 닫혀 있다(예전엔 열려 있어
 * 누구나 서버가 임의 URL을 가져오게 할 수 있었음 — IMPROVEMENTS E3). 존치 여부는 CLAUDE.md 우선 지시 3번.
 * Each URL is robots-checked, fetched politely, and staged in the review queue.
 */
export async function POST(req: Request) {
  const token = process.env.INGEST_TOKEN;
  if (!token) return NextResponse.json({ error: "disabled" }, { status: 404 });
  if (req.headers.get("x-ingest-token") !== token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues }, { status: 400 });
  }

  const results = [];
  for (const url of parsed.data.urls) {
    try {
      results.push(await ingestUrl(url));
    } catch (e) {
      results.push({ url, ok: false, reason: (e as Error).message });
    }
  }
  return NextResponse.json({ results });
}
