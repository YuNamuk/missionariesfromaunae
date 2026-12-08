// 작게 보이는 로컬 이미지 → 빌드 때 만든 WebP 썸네일 경로(scripts/make-thumbs.mjs, E9).
// 아바타·카드·지도 마커처럼 표시 크기가 작은 곳에만 쓴다. 크게 보는 곳(인물 상세 초상, 갤러리, 확대 보기)은 원본 유지.
// 로컬 public/{portraits,research-img,heritage}/*.jpg|png 만 바꾸고, 그 밖(Supabase Storage URL 등)은 그대로 돌려준다.
const THUMB_DIRS = /^\/(portraits|research-img|heritage)\/([^/?#]+)\.(?:jpe?g|png)$/i;

export function thumb(src: string): string;
export function thumb(src: string | null | undefined): string | undefined;
export function thumb(src: string | null | undefined): string | undefined {
  if (!src) return undefined;
  const m = src.match(THUMB_DIRS);
  return m ? `/thumbs/${m[1]}/${m[2]}.webp` : src;
}
