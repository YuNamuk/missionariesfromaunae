// 작게 보이는 이미지용 WebP 썸네일을 public/thumbs/ 에 만든다(E9).
// - 원본은 그대로 두고, 화면에서 아바타·카드처럼 작게 쓰는 곳만 lib/thumbs.ts 의 thumb() 로 바꿔 쓴다.
// - 산출물은 .gitignore(/public/thumbs) — prebuild·predev 가 매번 만든다. 이미 최신이면 건너뛴다.
// - Vercel 이미지 최적화(next/image)는 Hobby 월 변환 한도가 있어 쓰지 않는다 → 빌드 때 미리 만든다.
// 규칙을 바꾸면 lib/thumbs.ts 의 THUMB_DIRS 도 같이 고친다.
import { readdir, stat, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// 디렉터리 → 최대 가로(px). 표시 크기 × 2(레티나) 기준.
const DIRS = { portraits: 360, "research-img": 720, heritage: 720 };
const ROOT = path.join(process.cwd(), "public");
const OUT = path.join(ROOT, "thumbs");

let made = 0, kept = 0, failed = 0, before = 0, after = 0;
const t0 = Date.now();
for (const [dir, width] of Object.entries(DIRS)) {
  const src = path.join(ROOT, dir);
  const dst = path.join(OUT, dir);
  await mkdir(dst, { recursive: true });
  let names = [];
  try { names = await readdir(src); } catch { continue; }
  for (const name of names) {
    if (!/\.(jpe?g|png)$/i.test(name)) continue;
    const from = path.join(src, name);
    const to = path.join(dst, name.replace(/\.(jpe?g|png)$/i, ".webp"));
    const s = await stat(from);
    const d = await stat(to).catch(() => null);
    if (d && d.mtimeMs >= s.mtimeMs) { kept++; continue; }
    try {
      const info = await sharp(from).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 74 }).toFile(to);
      made++; before += s.size; after += info.size;
    } catch (e) {
      failed++; console.warn(`[thumbs] ${dir}/${name}: ${e.message}`);
    }
  }
}
const mb = (n) => (n / 1048576).toFixed(1);
console.log(`[thumbs] ${made} made (${mb(before)}MB → ${mb(after)}MB), ${kept} up to date, ${failed} failed, ${Date.now() - t0}ms`);
