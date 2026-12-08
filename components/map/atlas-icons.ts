// atlas.tsx에서 분리한 순수 헬퍼 — 색상 팔레트·org 색조·Leaflet divIcon 빌더·기하 계산.
// 상태/훅 없이 L·타입·서로에게만 의존하므로 동작이 동일하다(behavior-preserving 추출).
import L from "leaflet";
import type { MapPerson, MapPlace } from "./types";
import { colorSrc } from "@/lib/data/colorized";
import { thumb } from "@/lib/thumbs";

// Leaflet divIcon은 HTML 문자열이라 이름·라벨(관리자 편집·번역 값)을 그대로 넣으면 스크립트 삽입이 된다.
// 텍스트는 escHtml, CSS url() 안의 사진 주소는 cssUrl을 거친다. (IMPROVEMENTS E5)
const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => HTML_ESC[c]);
/** http(s) 또는 사이트 내부 경로만 허용하고, url('…')·style="…"을 깰 수 있는 문자는 퍼센트 인코딩. 그 밖은 null. */
export function cssUrl(u?: string | null): string | null {
  const t = (u ?? "").trim();
  if (!/^(https?:\/\/|\/(?!\/))/i.test(t)) return null;
  return t.replace(/['"()\\<>\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
}

/* ── warm archival palette (scoped to the immersive map view) ── */
export const C = {
  ink: "#251c14",
  muted: "#6b5e4b",
  faint: "#8a7a63",
  paper: "#f6efe1",
  paper2: "#efe1c3",
  panel: "rgba(255,251,242,.82)",
  line: "rgba(77,56,34,.18)",
  sea: "#0b1b2b",
};

// category accents (warm)
export const CAT_COLOR: Record<string, string> = {
  port: "#1f6f8b",
  origin: "#bf6b22",
  site: "#9b3d2d",
  person: "#875da7",
};

// person marker tint by org
export function orgTint(org: string) {
  if (org.includes("북장로회")) return "#1f6f8b";
  if (org.includes("북감리회")) return "#875da7";
  if (org.includes("권서") || org.includes("조선") || org.includes("개종")) return "#bf6b22";
  return "#3f7f4b";
}

export function personLatLng(base: [number, number], i: number, n: number): [number, number] {
  if (n <= 1) return [base[0] + 0.02, base[1] + 0.025];
  // 해바라기(황금각) 분포 — 완전한 원형 균등이 아니라 자연스러운 원반형으로 흩어 정돈.
  // 위도 보정(lonScale)으로 화면상 원형을 유지한다(경도 1°가 위도 1°보다 좁으므로).
  const GA = Math.PI * (3 - Math.sqrt(5)); // 황금각 ≈ 137.5°
  const maxR = 0.05 + Math.min(n, 12) * 0.0042;
  const r = maxR * Math.sqrt((i + 0.5) / n);
  const a = i * GA;
  const lonScale = 1 / Math.cos((base[0] * Math.PI) / 180);
  return [base[0] + r * Math.sin(a), base[1] + r * Math.cos(a) * lonScale];
}

export function labelHtml(text: string, top: number, dark: boolean) {
  const bg = dark ? "rgba(50,35,21,.86)" : "rgba(255,250,237,.92)";
  const color = dark ? "#fff8ed" : "#3f2f21";
  const border = dark ? "none" : "1px solid rgba(73,48,22,.18)";
  return `<div style="position:absolute;top:${top}px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${bg};color:${color};border:${border};border-radius:99px;padding:2px 7px;font-size:10.5px;font-weight:800;letter-spacing:-.01em;box-shadow:0 2px 6px rgba(46,28,14,.2);pointer-events:none;">${escHtml(text)}</div>`;
}

export function placeIcon(p: MapPlace, sel: boolean, dim: boolean, scale = 1, labels = true) {
  const color = CAT_COLOR[p.cat] ?? p.color;
  const size = Math.round((sel ? 38 : 30) * scale);
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;opacity:${dim ? 0.4 : 1};transition:opacity .2s;">
      <div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;background:${color};color:#fff8ec;font-size:${size * 0.46}px;font-weight:800;border:3px solid #fff8ec;box-shadow:0 5px 14px rgba(46,28,14,.4);${sel ? "outline:3px solid rgba(155,61,45,.4);outline-offset:2px;" : ""}">${escHtml(p.glyph)}</div>
      ${labels ? labelHtml(p.name, size + 3, true) : ""}
    </div>`,
  });
}

export function personIcon(p: MapPerson, sel: boolean, opacity: number, related: boolean, scale = 1, labels = true, colorPhoto = false) {
  const color = orgTint(p.org);
  const size = Math.round((sel ? 44 : related ? 36 : 30) * scale);
  const ring = sel ? "3px solid #9b3d2d" : related ? "2px solid #bf6b22" : `2px solid #fff8ec`;
  const photoUrl = cssUrl(thumb((colorPhoto && colorSrc(p.photo)) || p.photo));
  const inner = photoUrl
    ? `background:#efe1c3 center/cover url('${photoUrl}');`
    : `background:${color};display:flex;align-items:center;justify-content:center;color:#fff8ec;font-size:${size * 0.42}px;font-weight:800;`;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;opacity:${opacity};transition:opacity .2s;">
      <div style="${inner}width:${size}px;height:${size}px;border-radius:50%;border:${ring};box-shadow:0 4px 11px rgba(46,28,14,.45);">${photoUrl ? "" : escHtml(p.glyph)}</div>
      ${labels ? labelHtml(p.name, size + 3, false) : ""}
    </div>`,
  });
}

/** Rounded directional arrow + label, placed at an edge midpoint to show who
 *  influenced whom. Angle is the screen bearing from source → target. */
export function arrowIcon(angleDeg: number, color: string, label: string) {
  return L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:5px;white-space:nowrap;">
      <div style="transform:rotate(${angleDeg}deg);width:21px;height:21px;display:flex;align-items:center;justify-content:center;background:${color};border-radius:8px;box-shadow:0 2px 7px rgba(46,28,14,.45);">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff8ec" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5l8 7-8 7"/></svg>
      </div>
      ${label ? `<span style="background:rgba(40,26,14,.92);color:#fff8ec;font-size:10px;font-weight:800;padding:2px 8px;border-radius:99px;">${escHtml(label)}</span>` : ""}
    </div>`,
  });
}

/** 묶음(클러스터) 지점 마커 — 낮은 줌·미선택 상태에서 한 활동지 일대에 몰린 인물을
 *  '클릭해 펼치는 지점'으로 보여준다. 숫자(통계 오해 소지)는 두지 않고, 활동지 이름만
 *  라벨로 둔다. 클릭하면 그 일대로 확대되어 개별 마커로 펼쳐진다. */
export function clusterIcon(label: string, color: string) {
  const size = 34;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;cursor:pointer;">
      <div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff8ec;box-shadow:0 5px 14px rgba(46,28,14,.4);">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff8ec" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8.5v7M8.5 12h7"/></svg>
      </div>
      ${labelHtml(label, size + 3, true)}
    </div>`,
  });
}

/** Screen bearing (deg, CSS clockwise, 0 = →) from latlng a to b. */
export function bearingDeg(a: [number, number], b: [number, number]) {
  return (Math.atan2(-(b[0] - a[0]), b[1] - a[1]) * 180) / Math.PI;
}

// 두 좌표 사이 거리(km) — 유적 상세의 '인근 거점·묘역' 연결용.
export function distKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(bLat - aLat), dLng = toR(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toR(aLat)) * Math.cos(toR(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
