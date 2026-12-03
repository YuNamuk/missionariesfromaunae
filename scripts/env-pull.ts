/**
 * Vercel 프로젝트의 환경변수를 받아 .env.local 에 합친다. [[CLOUD-SETUP]]
 *
 *   npm run env:pull                      # production 값, 필요한 5개
 *   npm run env:pull -- --target preview  # preview 값
 *   npm run env:pull -- --all             # 프로젝트의 모든 변수
 *   npm run env:pull -- --dry-run         # 이름·상태만 보고, 파일은 안 씀
 *
 * 인증: 클라우드 세션에서는 프록시가 api.vercel.com 요청에 Vercel 토큰을 넣는다.
 *       로컬에서는 VERCEL_TOKEN 환경변수를 쓴다.
 * 값은 화면에 절대 찍지 않는다. .env.local 은 .gitignore 대상이다.
 * Vercel에서 'Sensitive'로 지정한 변수는 API로도 값을 읽을 수 없다 → 직접 입력해야 한다.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const PROJECT = opt("project", "missionaries");
const SCOPE = opt("scope", "yunamuks-projects"); // Vercel 팀 slug 또는 team_ 로 시작하는 팀 ID
const TARGET = opt("target", "production");
const FILE = opt("file", ".env.local");
const ALL = args.includes("--all");
const DRY = args.includes("--dry-run");

const WANTED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
];

// 프록시가 실제 토큰으로 바꿔 넣으므로 클라우드에서는 자리표시값이면 된다.
const TOKEN = process.env.VERCEL_TOKEN || "proxy-injected";
const API = opt("api", "https://api.vercel.com"); // 시험용 대체 주소

type Env = { id: string; key: string; type: string; target?: string[] | string };

async function api<T>(path: string): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${API}${path}${sep}${SCOPE.startsWith("team_") ? "teamId" : "slug"}=${encodeURIComponent(SCOPE)}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  if (!res.ok) {
    const code = body.error?.code ?? res.status;
    const hint =
      res.status === 403 || code === "forbidden"
        ? `토큰이 '${SCOPE}' 팀에 권한이 없습니다. Vercel 토큰을 이 팀까지 포함하는 범위로 다시 만들어 환경의 api.vercel.com 비밀값을 바꿔 주세요.`
        : res.status === 404
          ? `프로젝트 '${PROJECT}'를 찾지 못했습니다(--project / --scope 확인).`
          : "";
    throw new Error(`Vercel API ${res.status} ${code}. ${hint}`);
  }
  return body as T;
}

const targetsOf = (e: Env) => (Array.isArray(e.target) ? e.target : e.target ? [e.target] : []);

// .env 한 줄 값으로 안전하게 감싼다.
const quote = (v: string) => (/^[\w.:/@+=-]*$/.test(v) ? v : JSON.stringify(v));

async function main() {
  const { envs } = await api<{ envs: Env[] }>(`/v9/projects/${encodeURIComponent(PROJECT)}/env`);
  const forTarget = envs.filter((e) => targetsOf(e).includes(TARGET));
  const keys = ALL ? [...new Set(forTarget.map((e) => e.key))] : WANTED;

  const got: Record<string, string> = {};
  const report: string[] = [];
  for (const key of keys) {
    const e = forTarget.find((x) => x.key === key);
    if (!e) { report.push(`  -  ${key}: Vercel(${TARGET})에 없음`); continue; }
    if (e.type === "sensitive") { report.push(`  !  ${key}: Sensitive — API로 못 읽음, 직접 입력 필요`); continue; }
    if (DRY) { report.push(`  ?  ${key}: 있음(${e.type})`); continue; }
    const full = await api<{ value?: string }>(`/v1/projects/${encodeURIComponent(PROJECT)}/env/${e.id}`);
    if (typeof full.value !== "string" || full.value === "") { report.push(`  !  ${key}: 값이 비어 있음`); continue; }
    got[key] = full.value;
    report.push(`  ✓  ${key}`);
  }

  console.log(`[env-pull] ${SCOPE}/${PROJECT} · ${TARGET}${DRY ? " · dry-run" : ""}`);
  console.log(report.join("\n"));
  if (DRY || Object.keys(got).length === 0) return;

  // 기존 .env.local 의 다른 줄은 그대로 두고, 받은 키만 교체·추가한다.
  const lines = existsSync(FILE) ? readFileSync(FILE, "utf8").split("\n") : [];
  const seen = new Set<string>();
  const out = lines.map((line) => {
    const k = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1];
    if (k && k in got) { seen.add(k); return `${k}=${quote(got[k])}`; }
    return line;
  });
  while (out.length && out[out.length - 1] === "") out.pop();
  for (const [k, v] of Object.entries(got)) if (!seen.has(k)) out.push(`${k}=${quote(v)}`);
  writeFileSync(FILE, out.join("\n") + "\n", { mode: 0o600 });
  chmodSync(FILE, 0o600); // 이미 있던 파일도 본인만 읽게
  console.log(`[env-pull] ${FILE} 에 ${Object.keys(got).length}개 기록(값은 표시하지 않음).`);
}

main().catch((e) => {
  console.error(`[env-pull] 실패: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
