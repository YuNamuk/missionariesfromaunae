// 번역 데이터 기계 점검(읽기 전용). [[i18n-bilingual]]
//   npx tsx --env-file=.env.local scripts/i18n-lint.ts
// 잡는 것: 번역문 속 한글(미번역), 한 단어 안 라틴·키릴 혼용(예: Ённam), en/mn 사이 키·필드 누락, 값 모양 불일치(객체가 문자열로 저장 등).
// 참고문헌(refs·sources)은 원제를 그대로 두므로 한글 점검에서 뺀다. 문체·번역 품질은 잡지 못한다 — 원어민 검수 대상.
import { getServiceSupabase } from "../lib/db/supabase";

type V = unknown;
const HANGUL = /[가-힣]/;
const MIXED = /(?=[\p{L}]*[A-Za-z])(?=[\p{L}]*[Ѐ-ӿ])[\p{L}]+/u;

function* strings(v: V, path = ""): Generator<[string, string]> {
  if (typeof v === "string") yield [path, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* strings(v[i], `${path}[${i}]`);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) yield* strings(x, path ? `${path}.${k}` : k);
}
const kind = (v: V) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);

async function main() {
  const db = getServiceSupabase();
  const { data, error } = await db.from("app_settings").select("key,value").like("key", "i18n.%");
  if (error) throw error;
  const rows = new Map((data ?? []).map((r) => [r.key as string, r.value as V]));
  const out: Record<string, string[]> = { hangul: [], mixed: [], missing: [], shape: [] };

  for (const [key, value] of rows) {
    const m = key.match(/^i18n\.(en|mn)\.(.+)$/);
    if (!m) continue;
    const [, loc, rest] = m;
    for (const [p, s] of strings(value)) {
      const biblio = /^(refs|sources)\b/.test(p);
      if (!biblio && HANGUL.test(s)) out.hangul.push(`${key} :: ${p} | ${s.slice(0, 80)}`);
      const mix = s.match(MIXED);
      if (!biblio && mix) out.mixed.push(`${key} :: ${p} | ${mix[0]}`);
    }
    const other = rows.get(`i18n.${loc === "en" ? "mn" : "en"}.${rest}`);
    if (other === undefined) { out.missing.push(`${key} → ${loc === "en" ? "mn" : "en"} 없음`); continue; }
    if (kind(value) !== kind(other)) { out.shape.push(`${key}: ${kind(value)} vs ${kind(other)}`); continue; }
    if (kind(value) === "object") {
      const a = value as Record<string, V>, b = other as Record<string, V>;
      for (const k of Object.keys(a)) {
        if (!(k in b)) { if (loc === "en") out.missing.push(`i18n.mn.${rest}.${k} 없음`); continue; }
        if (kind(a[k]) !== kind(b[k])) out.shape.push(`${key}.${k}: ${kind(a[k])} vs ${kind(b[k])}`);
      }
    }
  }
  let total = 0;
  for (const [name, list] of Object.entries(out)) {
    const uniq = [...new Set(list)];
    total += uniq.length;
    console.log(`\n## ${name} (${uniq.length})`);
    uniq.slice(0, 40).forEach((l) => console.log("  " + l));
    if (uniq.length > 40) console.log(`  … 외 ${uniq.length - 40}건`);
  }
  console.log(`\n총 ${total}건`);
  process.exit(total ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
