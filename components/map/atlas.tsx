"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapContainer, TileLayer, Marker, Polyline, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { useSearchParams } from "next/navigation";
import { Search, X, ArrowRight, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Share2, Check } from "lucide-react";
import type { AtlasData, MapPerson, MapPlace } from "./types";
import { regionOf, REGIONS, ERAS, erasOf, DENOM_LIST, ROLE_LIST, peakYear } from "@/lib/data/meta";
import { HERITAGE, type HeritageSite } from "@/lib/data/heritage";
import { BURIED_EXTRA, BURIED_SOURCE, BURIED_TOTAL } from "@/lib/data/cemetery";
import { PERSON_COORD } from "@/lib/data/person-coord";
import { C, CAT_COLOR, orgTint, personLatLng, labelHtml, placeIcon, personIcon, arrowIcon, bearingDeg, distKm, clusterIcon, escHtml } from "./atlas-icons";
import { useColorMode, Portrait } from "@/components/color-mode";
import { useLocale } from "@/components/locale-mode";
import { tl } from "@/lib/i18n/labels";
import { colorSrc, bwSrc } from "@/lib/data/colorized";
import { thumb } from "@/lib/thumbs";
import { useMapSettings } from "@/components/map-settings";

// ── 시대별 정세(역사 국경) 오버레이 ──────────────────────────────
// 출처: historical-basemaps (github.com/aourednik/historical-basemaps, ODbL).
const GEO_YEARS = [1880, 1900, 1914, 1920, 1938, 1945, 1960];
const geoCache = new Map<number, unknown>();
function nearestGeoYear(y: number) {
  return GEO_YEARS.reduce((b, c) => (Math.abs(c - y) < Math.abs(b - y) ? c : b), GEO_YEARS[0]);
}
function koreaEra(y: number, locale: string = "ko") {
  const pick = (ko: string, en: string, mn: string) => (locale === "mn" ? mn : locale === "en" ? en : ko);
  if (y < 1897) return pick("조선", "Joseon", "Жусон");
  if (y < 1910) return pick("대한제국", "Korean Empire", "Солонгосын эзэнт гүрэн");
  if (y < 1945) return pick("일제강점기 (조선)", "Japanese Colonial Era", "Японы колоничлолын үе");
  return pick("대한민국", "Republic of Korea", "БНСУ");
}
// 동아시아 bbox 안에 좌표가 하나라도 있으면 표시 대상
function inEastAsia(geom: { coordinates?: unknown } | null): boolean {
  let hit = false;
  const scan = (a: unknown): void => {
    if (hit || !Array.isArray(a)) return;
    if (typeof a[0] === "number") {
      const lng = a[0] as number, lat = a[1] as number;
      if (lng >= 95 && lng <= 150 && lat >= 18 && lat <= 55) hit = true;
      return;
    }
    for (const x of a) { if (hit) return; scan(x); }
  };
  if (geom?.coordinates) scan(geom.coordinates);
  return hit;
}
function geoTint(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return `hsl(${h},45%,55%)`;
}
/** Fetches the nearest-year world boundaries and paints East Asia faintly. */
function HistoricalOverlay({ year, on }: { year: number; on: boolean }) {
  const map = useMap();
  const layerRef = useRef<L.GeoJSON | null>(null);
  useEffect(() => {
    const clear = () => { if (layerRef.current) { map.removeLayer(layerRef.current); layerRef.current = null; } };
    if (!on) { clear(); return; }
    let cancelled = false;
    const fy = nearestGeoYear(year);
    (async () => {
      try {
        let gj = geoCache.get(fy) as { features?: { geometry: { coordinates?: unknown }; properties?: Record<string, string> }[] } | undefined;
        if (!gj) {
          const res = await fetch(`https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/world_${fy}.geojson`);
          gj = await res.json();
          geoCache.set(fy, gj);
        }
        if (cancelled || !gj?.features) return;
        clear();
        const nameOf = (p?: Record<string, string>) => p?.NAME ?? p?.name ?? p?.SUBJECTO ?? "";
        const layer = L.geoJSON({ type: "FeatureCollection", features: gj.features.filter((f) => inEastAsia(f.geometry)) } as never, {
          style: (f) => ({ color: "rgba(74,52,30,.6)", weight: 1, fillColor: geoTint(nameOf((f as { properties?: Record<string, string> }).properties)), fillOpacity: 0.12 }),
          onEachFeature: (f, l) => { const nm = nameOf((f as { properties?: Record<string, string> }).properties); if (nm) l.bindTooltip(nm, { sticky: true, className: "reltip" }); },
        });
        layer.addTo(map);
        if (layerRef.current) map.removeLayer(layerRef.current);
        layerRef.current = layer;
      } catch { /* 네트워크 실패 시 조용히 무시 */ }
    })();
    return () => { cancelled = true; };
  }, [on, year, map]);
  useEffect(() => () => { if (layerRef.current) map.removeLayer(layerRef.current); }, [map]);
  return null;
}

/** Re-measures the map after the side panels collapse/expand. */
function InvalidateOnResize({ deps }: { deps: unknown[] }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return null;
}

const ZOOM_PRESET: Record<string, { maxZoom: number; pad: number }> = {
  loose: { maxZoom: 8.5, pad: 90 },
  normal: { maxZoom: 12.5, pad: 58 },
  // 서울권은 인물이 실제 사역지(정동·새문안·세브란스·연동·연희…)에 수백 m 간격으로
  // 몰려 있어, 관계선을 또렷이 보려면 깊이 들어가야 한다. maxZoom은 '상한'이라
  // 관계가 넓게 퍼진 인물은 flyToBounds가 알아서 덜 확대하고, 정동처럼 좁게
  // 뭉친 경우에만 16~17까지 파고들어 마커가 서로 떨어져 보인다.
  tight: { maxZoom: 16.5, pad: 24 },
};

/** Flies the camera to fit the current selection + its relationship network. */
function FitToSelection({ targets, focusKey, fit, skipFirst, skipRef }: { targets: [number, number][]; focusKey: string; fit: string; skipFirst: boolean; skipRef?: React.MutableRefObject<boolean> }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (skipRef?.current) { skipRef.current = false; first.current = false; return; } // 뒤로가기: 저장된 지도 상태 복원이 우선
    if (first.current) {
      first.current = false;
      // 첫 실행: 맞출 대상이 없으면(홈 내러티브) 넓은 지도 유지. 단, 딥링크로 진입해
      // 이미 선택(타깃)이 있으면 그 위치로 줌인한다.
      if (skipFirst && targets.length === 0) return;
    }
    if (targets.length === 0) return;
    const { maxZoom, pad } = ZOOM_PRESET[fit] ?? ZOOM_PRESET.tight;
    const run = () => {
      if (targets.length === 1) map.flyTo(targets[0], maxZoom, { duration: 0.5, easeLinearity: 0.25 });
      else map.flyToBounds(L.latLngBounds(targets), { paddingTopLeft: [pad + 20, pad], paddingBottomRight: [pad + 20, pad + 50], maxZoom, duration: 0.5, easeLinearity: 0.25 });
    };
    // 폰에서 상세 패널이 열려 지도가 숨겨진 동안(display:none → 크기 0)에는 줌 계산이 NaN이 되어
    // Leaflet이 예외를 던지고 페이지 전체가 죽는다. 지도가 다시 보여 크기가 생기면(resize) 그때 맞춘다.
    const sized = () => { const s = map.getSize(); return s.x > 0 && s.y > 0; };
    if (sized()) { run(); return; }
    const onResize = () => { if (!sized()) return; map.off("resize", onResize); run(); };
    map.on("resize", onResize);
    return () => { map.off("resize", onResize); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, fit]);
  return null;
}

type MapView = { center: [number, number]; zoom: number };
// 홈(시작 내러티브)의 기본 넓은 지도 뷰 — MapContainer center/zoom과 동일.
const HOME_VIEW: MapView = { center: [38.4, 127.5], zoom: 6 };

/** 전용 pane(레이어) 생성 — 위도 기반 z-index와 무관하게 항상 인물 > 유적 > 장소
 *  순으로 그려지도록 한다(겹쳐도 인물 아이콘이 가려지지 않음). */
function MapPanes() {
  const map = useMap();
  useEffect(() => {
    const mk = (name: string, z: number) => { if (!map.getPane(name)) { const p = map.createPane(name); p.style.zIndex = String(z); } };
    mk("placesPane", 590);   // 기본 markerPane(600) 아래
    mk("heritagePane", 605);
    mk("peoplePane", 620);   // 항상 위
    mk("selectedPane", 650); // 선택된 마커는 종류 불문 겹친 마커들 위로
  }, [map]);
  return null;
}
/** Holds a ref to the map and tracks the last settled view (center+zoom) so the
 *  detail-card back button can restore the previous map state, not just the card. */
function MapBinder({ mapRef, viewRef }: { mapRef: React.MutableRefObject<L.Map | null>; viewRef: React.MutableRefObject<MapView | null> }) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
    const grab = () => { const c = map.getCenter(); viewRef.current = { center: [c.lat, c.lng], zoom: map.getZoom() }; };
    grab();
    map.on("moveend zoomend", grab);
    return () => { map.off("moveend zoomend", grab); };
  }, [map, mapRef, viewRef]);
  return null;
}

/** 현재 줌 레벨을 React 상태로 끌어올린다 — 낮은 줌에서 인물 마커를 '지역 묶음'으로
 *  접고(클러스터링), 줌인하면 펼치기 위해 필요. */
function ZoomLevel({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMap();
  useEffect(() => {
    const f = () => onZoom(map.getZoom());
    f();
    map.on("zoomend", f);
    return () => { map.off("zoomend", f); };
  }, [map, onZoom]);
  return null;
}

/** Continuous, cursor-anchored wheel zoom — replaces Leaflet's stepped wheel
 *  handler with a per-frame interpolation so zooming feels smooth (Google-Maps
 *  style) instead of jumping a whole level at a time. */
function SmoothWheelZoom({ speed = 1 }: { speed?: number }) {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    let goal: { zoom: number; latlng: L.LatLng } | null = null;
    let active = false;
    let raf = 0;
    const frame = () => {
      if (!goal) { active = false; return; }
      const cur = map.getZoom();
      const diff = goal.zoom - cur;
      if (Math.abs(diff) < 0.02) {
        map.setZoomAround(goal.latlng, goal.zoom, { animate: false });
        goal = null; active = false; return;
      }
      map.setZoomAround(goal.latlng, cur + diff * 0.32, { animate: false });
      raf = requestAnimationFrame(frame);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // normalize line/page wheel modes to pixels so mice and trackpads agree
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const px = e.deltaY * unit;
      const pt = map.mouseEventToContainerPoint(e);
      const latlng = map.containerPointToLatLng(pt);
      const base = goal ? goal.zoom : map.getZoom();
      const zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), base - px * 0.0024 * speed));
      goal = { zoom, latlng };
      if (!active) { active = true; map.stop(); raf = requestAnimationFrame(frame); }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { el.removeEventListener("wheel", onWheel); cancelAnimationFrame(raf); };
  }, [map, speed]);
  return null;
}

/** Faint chips placed where each off-screen connection line crosses the edge. */
function OffscreenIndicators({ targets, origin, onPick }: { targets: { id: string; name: string; place: string; lat: number; lng: number }[]; origin: [number, number] | null; onPick: (id: string) => void }) {
  const map = useMap();
  const [chips, setChips] = useState<{ id: string; name: string; place: string; x: number; y: number }[]>([]);
  useEffect(() => {
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const update = () => {
      const size = map.getSize();
      const m = 18;
      const o = origin ? map.latLngToContainerPoint(origin) : { x: size.x / 2, y: size.y / 2 };
      const out: { id: string; name: string; place: string; x: number; y: number }[] = [];
      for (const t of targets) {
        const p = map.latLngToContainerPoint([t.lat, t.lng]);
        if (p.x >= 0 && p.x <= size.x && p.y >= 0 && p.y <= size.y) continue;
        // intersection of the line origin→target with the inset viewport rect
        const dx = p.x - o.x, dy = p.y - o.y;
        let tmin = 1;
        const cands: number[] = [];
        if (dx > 0) cands.push((size.x - m - o.x) / dx);
        if (dx < 0) cands.push((m - o.x) / dx);
        if (dy > 0) cands.push((size.y - m - o.y) / dy);
        if (dy < 0) cands.push((m - o.y) / dy);
        for (const c of cands) {
          if (c <= 0 || c > 1) continue;
          const ix = o.x + c * dx, iy = o.y + c * dy;
          if (ix >= m - 1 && ix <= size.x - m + 1 && iy >= m - 1 && iy <= size.y - m + 1) tmin = Math.min(tmin, c);
        }
        out.push({ id: t.id, name: t.name, place: t.place, x: clamp(o.x + tmin * dx, m, size.x - m), y: clamp(o.y + tmin * dy, m, size.y - m) });
      }
      setChips(out);
    };
    update();
    map.on("move zoom resize zoomend moveend", update);
    return () => { map.off("move zoom resize zoomend moveend", update); };
  }, [map, targets, origin]);
  if (!chips.length) return null;
  return createPortal(
    <>
      {chips.map((c) => (
        <button key={c.id} onClick={() => onPick(c.id)} title={`${c.place}의 ${c.name}`}
          style={{ position: "absolute", left: c.x, top: c.y, transform: "translate(-50%,-50%)", zIndex: 450, display: "flex", flexDirection: "column", alignItems: "center", gap: 1, padding: "3px 7px", borderRadius: 99, background: "rgba(50,35,21,.55)", color: "rgba(255,248,236,.78)", border: "1px solid rgba(255,248,236,.18)", cursor: "pointer", fontSize: 9.5, fontWeight: 800, whiteSpace: "nowrap", lineHeight: 1.25 }}>
          <span>↟ {c.name}</span>
          <span style={{ opacity: 0.7, fontSize: 8.5 }}>{c.place}</span>
        </button>
      ))}
    </>,
    map.getContainer(),
  );
}

/** Warm zoom / reset controls rendered inside the map. */
function MapControls({ locale }: { locale: string }) {
  const map = useMap();
  const T = (ko: string, en: string, mn: string) => (locale === "mn" ? mn : locale === "en" ? en : ko);
  const btn: React.CSSProperties = { width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(73,48,22,.2)", background: "rgba(255,250,237,.92)", color: "#493728", cursor: "pointer", fontSize: 18, fontWeight: 900, lineHeight: 1 };
  return createPortal(
    <div style={{ position: "absolute", right: 16, bottom: 16, zIndex: 500, display: "flex", flexDirection: "column", borderRadius: 12, overflow: "hidden", boxShadow: "0 6px 18px rgba(46,28,14,.3)" }}>
      <button title={T("확대", "Zoom in", "Томруулах")} onClick={() => map.zoomIn()} style={{ ...btn, borderBottom: 0 }}>＋</button>
      <button title={T("축소", "Zoom out", "Жижигрүүлэх")} onClick={() => map.zoomOut()} style={{ ...btn, borderBottom: 0 }}>−</button>
      <button title={T("처음 위치", "Reset view", "Эхний байрлал")} onClick={() => map.flyTo([38.4, 127.5], 6, { duration: 0.5 })} style={{ ...btn, fontSize: 14 }}>⤾</button>
    </div>,
    map.getContainer(),
  );
}

/** Compact hover/click dropdown used for the data-bank filter menu bar. */
function MenuBtn({ id, label, count, openMenu, setOpenMenu, wide, mega, children }: { id: string; label: string; count?: number; openMenu: string | null; setOpenMenu: (v: string | null) => void; wide?: boolean; mega?: boolean; children: React.ReactNode }) {
  const open = openMenu === id;
  // mega: 카테고리를 여러 열로 한눈에 펼치는 넓은 패널(필터용). 화면 밖으로 나가지 않게 오른쪽 정렬.
  const panelPos: React.CSSProperties = mega
    ? { position: "absolute", top: "100%", right: 0, paddingTop: 6, width: "min(720px, 92vw)", zIndex: 900 }
    : { position: "absolute", top: "100%", left: 0, paddingTop: 6, width: wide ? 300 : 196, zIndex: 900 };
  return (
    <div style={{ position: "relative" }} onMouseEnter={() => setOpenMenu(id)} onMouseLeave={() => setOpenMenu(open ? null : openMenu)}>
      <button onClick={() => setOpenMenu(open ? null : id)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 11px", borderRadius: 10, border: `1px solid ${open ? "#9b3d2d" : C.line}`, background: open ? "#9b3d2d" : count ? "#f2e3c8" : "rgba(255,255,255,.6)", color: open ? "#fff8ed" : "#5f4d39", cursor: "pointer", fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>
        {label}
        {count ? <span style={{ background: open ? "rgba(255,255,255,.3)" : "#9b3d2d", color: "#fff8ed", borderRadius: 99, padding: "0 6px", fontSize: 10.5, fontWeight: 800 }}>{count}</span> : null}
        <span style={{ fontSize: 9, opacity: 0.7 }}>▾</span>
      </button>
      {open && (
        // top:100% + 위쪽 패딩으로 버튼↔패널 사이 틈을 메워(호버 브리지) 끊김 없이 유지
        <div style={panelPos}>
          <div style={{ maxHeight: mega ? "72vh" : 360, overflowY: "auto", background: "rgba(255,250,237,.99)", border: `1px solid ${C.line}`, borderRadius: 13, boxShadow: "0 14px 32px rgba(46,28,14,.24)", padding: mega ? 12 : 7 }}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

/** A single checkable filter row inside a MenuBtn dropdown. radio=단일 선택(원형 표시). */
function FacetRow({ label, sub, on, onClick, radio }: { label: string; sub?: string; on: boolean; onClick: () => void; radio?: boolean }) {
  return (
    <button onClick={onClick} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, width: "100%", textAlign: "left", border: 0, background: on ? "#f2e3c8" : "transparent", borderRadius: 8, padding: "8px 9px", cursor: "pointer", color: "#4a3a28", fontSize: 12.5, fontWeight: on ? 800 : 600 }}>
      <span>{label}{sub ? <span style={{ color: C.muted, fontWeight: 500 }}> · {sub}</span> : null}</span>
      <span style={{ flex: "0 0 auto", width: 15, height: 15, borderRadius: radio ? 99 : 4, border: `1.5px solid ${on ? "#9b3d2d" : C.line}`, background: on ? "#9b3d2d" : "transparent", color: "#fff8ed", fontSize: radio ? 9 : 11, lineHeight: "13px", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center" }}>{on ? (radio ? "●" : "✓") : ""}</span>
    </button>
  );
}

type Selected = { kind: "place" | "person" | "event" | "heritage" | "buried"; id: string } | null;

// 선교 유적지 유형별 색·글리프
const HERITAGE_STYLE: Record<string, { color: string; glyph: string }> = {
  "교회": { color: "#7a4a9e", glyph: "✝" },
  "학교": { color: "#2f7d6b", glyph: "✎" },
  "병원": { color: "#b5482f", glyph: "✚" },
  "선교부": { color: "#3a6ea5", glyph: "⌂" },
  "사택·양관": { color: "#9c6b1f", glyph: "⌂" },
  "기념관": { color: "#806040", glyph: "▣" },
  "마을·구역": { color: "#5f7a2f", glyph: "❖" },
};
function heritageStyle(t: string) { return HERITAGE_STYLE[t] ?? { color: "#6b5e4b", glyph: "◆" }; }
/** 생몰("1872–1909")에서 향년(별세 나이). 유아·미상은 null. */
function ageFromLife(life?: string): number | null {
  if (!life) return null;
  const m = life.match(/(\d{4})\D+(\d{4})/);
  if (!m) return null;
  const a = Number(m[2]) - Number(m[1]);
  return a >= 1 && a < 115 ? a : null;
}
function heritageIcon(h: HeritageSite, sel: boolean, dim: boolean) {
  const { color, glyph } = heritageStyle(h.type);
  const size = sel ? 30 : 22;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px;opacity:${dim ? 0.32 : 1};transition:opacity .2s;">
      <div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:7px;background:${color};color:#fff8ec;font-size:${size * 0.5}px;font-weight:800;border:2px solid #fff8ec;box-shadow:0 3px 9px rgba(46,28,14,.4);${sel ? "outline:3px solid rgba(122,74,158,.4);outline-offset:2px;" : ""}">${escHtml(glyph)}</div>
      ${labelHtml(h.name, size + 2, false)}
    </div>`,
  });
}
export type Lens = "people" | "era" | "cemetery" | "network" | "history";

// 인물들이 가장 활발하던 시점 — '시대 흐름(era)' 렌즈의 기본 연도
function defaultYear(data: AtlasData) {
  return peakYear(data.people.map((p) => p.active), data.yearMin, data.yearMax);
}
// 개척기(시초) 기본 연도 — 지도 첫 진입 시 한국 선교의 시초 인물(알렌·언더우드·
// 아펜젤러·스크랜튼·로스·헐버트)이 먼저 보이도록 이 시점 스냅샷으로 연다.
const PIONEER_YEAR = 1887;
// 한국 선교의 시초 인물 — 지도 인트로에서 가장 먼저 '나열'해 보여준다(성경 선구자→첫 입국→개척 1세대).
const PIONEER_IDS = ["leesujeong", "ross", "allen", "underwood", "appenzeller", "mscranton", "gale", "moffett"];

export function Atlas({ data, lens = "people" }: { data: AtlasData; lens?: Lens }) {
  const peak = useMemo(() => defaultYear(data), [data]);
  const pioneerYear = useMemo(() => Math.max(data.yearMin, Math.min(data.yearMax, PIONEER_YEAR)), [data]);
  const [year, setYear] = useState(lens === "era" ? peak : pioneerYear);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Selected>(() => {
    if (lens === "history") return { kind: "event", id: "0" };
    if (lens === "cemetery") {
      const names = new Set(data.people.map((p) => p.burial).filter(Boolean));
      const first = data.places.find((pl) => names.has(pl.name));
      return first ? { kind: "place", id: first.id } : null;
    }
    // 홈(people)은 자동 선택 없이 '조선 선교의 흐름' 내러티브로 진입.
    return null;
  });
  // 상세 카드 뒤로가기: (선택 + 지도 상태) 이력 스택. 새 선택은 push, 뒤로가기는 pop.
  type Hist = { sel: Selected; view: MapView | null };
  const [history, setHistory] = useState<Hist[]>([]);
  const selKey = (s: Selected) => (s ? `${s.kind}:${s.id}` : "");
  const prevSelRef = useRef<Selected>(null);
  const goingBackRef = useRef(false);
  const firstSelRun = useRef(true);
  const mapRef = useRef<L.Map | null>(null);
  const viewRef = useRef<MapView | null>(null);
  const skipFitRef = useRef(false);
  useEffect(() => {
    if (firstSelRun.current) { firstSelRun.current = false; prevSelRef.current = selected; return; }
    if (selKey(prevSelRef.current) !== selKey(selected)) {
      if (goingBackRef.current) goingBackRef.current = false;
      // 직전 카드 + 그때의 지도 상태(현재 정착 뷰)를 함께 저장
      else setHistory((h) => [...h, { sel: prevSelRef.current, view: viewRef.current }]);
    }
    prevSelRef.current = selected;
  }, [selected]);
  const goBack = () => {
    // 이력이 있으면 직전 상태로, 없으면(이력 소실 등) 항상 시작 화면으로 복귀.
    const hasHist = history.length > 0;
    const entry: Hist = hasHist ? history[history.length - 1] : { sel: null, view: HOME_VIEW };
    goingBackRef.current = true;
    skipFitRef.current = true; // 자동 줌 대신 저장된 지도 상태 복원
    if (hasHist) setHistory((h) => h.slice(0, -1));
    // 카드(선택)와 지도(뷰)를 '한 묶음'으로 되돌린다. setSelected가 같은 값이어도
    // 이력이 어긋나지 않도록 prevSelRef를 직접 동기화(효과가 안 돌 때 대비).
    setSelected(entry.sel);
    prevSelRef.current = entry.sel;
    // 시작 내러티브(선택 없음)로 복귀하면 항상 홈의 넓은 지도로, 그 외엔 저장된 뷰로.
    const target = entry.sel ? entry.view : HOME_VIEW;
    if (target && mapRef.current) mapRef.current.flyTo(target.center, target.zoom, { duration: 0.5, easeLinearity: 0.25 });
    else skipFitRef.current = false; // 저장된 뷰가 없으면 복원된 선택에 맞춰 자동 줌
  };
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [shared, setShared] = useState(false);
  // 폰: 첫 화면은 전체 지도(패널 닫힘). 마커/항목을 고르면 우측 상세를 하단 시트로 연다.
  // 기준 폭은 아래 CSS의 폰 레이아웃(@media max-width:820px, 패널이 열리면 지도를 숨김)과 같아야 한다.
  const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width:820px)").matches;
  useEffect(() => { if (isPhone()) { setLeftOpen(false); setRightOpen(false); } }, []);
  useEffect(() => { if (selected && isPhone()) setRightOpen(true); }, [selected]);
  // 지도 표시 설정(줌 강도·마커 크기·이름표)은 상단 헤더의 ⚙에서 조작 — 전역 컨텍스트 구독.
  const { fit, markerScale, showLabels } = useMapSettings();

  // 대표만 보기(기본 노출 축소) · 필터(교단·지역·시대·역할) · 관계망 집중
  const [featuredOnly, setFeaturedOnly] = useState(lens === "people" || lens === "era");
  const [filters, setFilters] = useState<{ denom: string[]; region: string[]; era: string[]; role: string[]; country: string[] }>({ denom: [], region: [], era: [], role: [], country: [] });
  const [netFocus, setNetFocus] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [listAll, setListAll] = useState(false); // 리스트바: 대표만/전체
  const [pickerOpen, setPickerOpen] = useState(false); // 인물 드롭다운: 마우스 영역 안이면 유지
  const [showGeo, setShowGeo] = useState(false); // 시대별 정세(역사 국경) 오버레이
  const [mapZoom, setMapZoom] = useState(6); // 현재 줌(클러스터 접기/펼치기 판단용)
  const [showHeritage, setShowHeritage] = useState(false); // 선교 유적지 레이어 (메뉴/토글로 켤 때만)
  const [showCemeteries, setShowCemeteries] = useState(true); // 선교 묘역 마커 레이어
  const [showStations, setShowStations] = useState(true); // 주요 거점(항구·선교부 등) 마커 레이어
  const [showPeople, setShowPeople] = useState(true); // 선교사(인물) 마커 레이어
  const [showNetwork, setShowNetwork] = useState(false); // 관계망(인물 간 관계선) 표시
  const { color: colorPhoto } = useColorMode(); // 초상 컬러 복원본 보기(전역)
  const { locale } = useLocale();
  const T = (ko: string, en: string, mn: string) => (locale === "mn" ? mn : locale === "en" ? en : ko);
  // 선교 유적지 번역 오버레이(로케일) 조회 헬퍼.
  const hL = (h: { id: string; name: string; city: string; region?: string; summary?: string; unesco?: string }) => {
    const t = data.heritage?.[h.id];
    return { name: t?.name || h.name, city: t?.city || h.city, region: t?.region || h.region, summary: t?.summary || h.summary, unesco: t?.unesco || h.unesco };
  };
  // 컬러 모드일 때 인물 초상(마커·리스트·관련 인물·바로가기 아이콘)을 복원 컬러본으로 스왑.
  // 지도 안의 초상은 모두 작은 아바타 → 빌드 썸네일(lib/thumbs.ts).
  const cphoto = (s: string | null | undefined) => thumb((colorPhoto ? colorSrc(s) : bwSrc(s)) || s);
  // 클러스터 스파이더리: 클릭한 클러스터의 인물들을 중심 주위로 부채꼴(많으면 나선) 펼침.
  const [spiderId, setSpiderId] = useState<string | null>(null);
  const spiderPositions = (center: [number, number], n: number): [number, number][] => {
    const map = mapRef.current;
    if (!map) return Array(n).fill(center);
    const c = map.latLngToLayerPoint(L.latLng(center[0], center[1]));
    return Array.from({ length: n }, (_, i) => {
      let x: number, y: number;
      if (n <= 9) { // 원형 한 겹
        const r = 26 + n * 4, a = (i / n) * 2 * Math.PI - Math.PI / 2;
        x = c.x + r * Math.cos(a); y = c.y + r * Math.sin(a);
      } else { // 나선(겹침 방지)
        const a = i * 0.6, r = 16 + a * 9;
        x = c.x + r * Math.cos(a); y = c.y + r * Math.sin(a);
      }
      const ll = map.layerPointToLatLng(L.point(x, y));
      return [ll.lat, ll.lng] as [number, number];
    });
  };
  // 줌이 바뀌면 펼친 클러스터는 접는다(부채꼴 위치는 특정 줌의 픽셀 기준이므로).
  useEffect(() => { setSpiderId(null); }, [mapZoom]);
  // 헤더 ⚙의 '뷰 초기화' — 지도 시점·선택·필터·관계 집중을 기본값으로 되돌린다.
  useEffect(() => {
    const onReset = () => {
      mapRef.current?.flyTo([38.4, 127.5], 6, { duration: 0.5 });
      setSelected(null);
      clearFilters();
      setNetFocus(false);
    };
    window.addEventListener("atlas:reset", onReset);
    return () => window.removeEventListener("atlas:reset", onReset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggleFacet = (axis: keyof typeof filters, key: string) =>
    setFilters((f) => ({ ...f, [axis]: f[axis].includes(key) ? f[axis].filter((k) => k !== key) : [...f[axis], key] }));
  const setFacet = (axis: keyof typeof filters, keys: string[]) => setFilters((f) => ({ ...f, [axis]: keys }));
  const clearFilters = () => setFilters({ denom: [], region: [], era: [], role: [], country: [] });
  const facetCount = filters.denom.length + filters.region.length + filters.era.length + filters.role.length + filters.country.length;
  // 파송 나라 목록(데이터에서 도출)
  const COUNTRIES = useMemo(() => [...new Set(data.people.map((p) => p.country).filter(Boolean))], [data.people]);

  // false = 전체 보기; true = 특정 연도 시점 스냅샷(생존·활동 중인 인물만)
  const [snapshot, setSnapshot] = useState(lens === "era" || lens === "people");

  // ── 연도/스냅샷은 localStorage 캐시, 필터/대표만은 URL 파라미터로(헤더 메뉴 연동) ──
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = window.localStorage.getItem("atlas-view2");
      if (raw) {
        const v = JSON.parse(raw);
        if (typeof v.year === "number") setYear(v.year);
        if (typeof v.snapshot === "boolean") setSnapshot(v.snapshot);
      } else if (lens !== "era") {
        setYear(pioneerYear); // 캐시 없는 첫 진입 → 개척기(시초 인물) 스냅샷
        setSnapshot(true);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    try { window.localStorage.setItem("atlas-view2", JSON.stringify({ year, snapshot })); } catch {}
  }, [year, snapshot]);

  // 헤더 메뉴 = 내비게이션(인물·묘역·연도)만 URL로 전달. 필터는 아래 패널의
  // 클라이언트 상태가 전담(즉시 반응) → 필터를 URL과 동기화하지 않아 빠르다.
  const sp = useSearchParams();
  const navSig = `${sp.get("person") ?? ""}|${sp.get("focus") ?? ""}|${sp.get("heritage") ?? ""}|${sp.get("buried") ?? ""}|${sp.get("y") ?? ""}`;
  useEffect(() => {
    const person = sp.get("person");
    const focus = sp.get("focus");
    const heritage = sp.get("heritage");
    const buried = sp.get("buried");
    const y = sp.get("y");
    if (person) setSelected({ kind: "person", id: person });
    else if (buried) setSelected({ kind: "buried", id: buried });
    else if (heritage && heritage !== "all") setSelected({ kind: "heritage", id: heritage });
    else if (focus) setSelected({ kind: "place", id: focus });
    if (heritage) setShowHeritage(true); // 유적지 메뉴를 누르면 레이어 표시
    if (y) { setYear(Number(y)); setSnapshot(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navSig]);

  // C5 공유/딥링크: 현재 선택(인물·묘역·유적·안장자 + 스냅샷 연도)을 URL로.
  const shareUrl = () => {
    const p = new URLSearchParams();
    if (selected?.kind === "person") p.set("person", selected.id);
    else if (selected?.kind === "buried") p.set("buried", selected.id);
    else if (selected?.kind === "heritage") p.set("heritage", selected.id);
    else if (selected?.kind === "place") p.set("focus", selected.id);
    if (snapshot) p.set("y", String(year));
    const qs = p.toString();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/${qs ? `?${qs}` : ""}`;
  };
  const doShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    } catch {}
  };
  const setYearSnapshot = (y: number) => { setYear(y); setSnapshot(true); };
  // 조선 사역 구간(다중 구간 포함) 안에 들어와야 그 시점에 표시
  const yearOK = (p: MapPerson) => !snapshot || p.active.some(([s, e]) => s <= year && year <= e);

  const q = query.trim().toLowerCase();
  const matchPerson = (p: MapPerson) =>
    !q || [p.name, p.en, p.org, p.role, p.summary, p.placeName, ...p.roleTags, p.denom].join(" ").toLowerCase().includes(q);
  const matchPlace = (p: MapPlace) =>
    !q || [p.name, p.catLabel, p.summary].join(" ").toLowerCase().includes(q);
  // 교단·지역·시대·역할 필터(각 축은 OR, 축 간에는 AND). 빈 축은 통과.
  const facetMatch = (p: MapPerson) =>
    (!filters.denom.length || filters.denom.includes(p.denom)) &&
    (!filters.region.length || filters.region.includes(regionOf(p.place))) &&
    (!filters.era.length || erasOf(p.active).some((e) => filters.era.includes(e))) &&
    (!filters.role.length || p.roleTags.some((r) => filters.role.includes(r))) &&
    (!filters.country.length || filters.country.includes(p.country));

  const visiblePeople = useMemo(
    () => data.people.filter((p) => yearOK(p) && matchPerson(p) && facetMatch(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.people, year, snapshot, q, filters],
  );
  const visiblePlaces = useMemo(() => data.places.filter(matchPlace), [data.places, q]);

  // cemeteries = places recorded as someone's burial site
  const cemeteries = useMemo(() => {
    const names = new Set(data.people.map((p) => p.burial).filter(Boolean));
    return data.places.filter((pl) => names.has(pl.name));
  }, [data]);
  const buriedAt = (placeName: string) => data.people.filter((p) => p.burial === placeName);
  const cemeteryIds = useMemo(() => new Set(cemeteries.map((c) => c.id)), [cemeteries]);

  const selPerson =
    selected?.kind === "person" ? data.people.find((p) => p.id === selected.id) ?? null : null;
  const selPlace =
    selected?.kind === "place" ? data.places.find((p) => p.id === selected.id) ?? null : null;
  const selEvent =
    selected?.kind === "event" ? data.events[Number(selected.id)] ?? null : null;
  const selHeritage =
    selected?.kind === "heritage" ? HERITAGE.find((h) => h.id === selected.id) ?? null : null;
  // 안장자 상세: id = "<cemeteryPlaceId>::<index>"
  const selBuried = (() => {
    if (selected?.kind !== "buried") return null;
    const [cemId, idxs] = selected.id.split("::");
    const b = BURIED_EXTRA[cemId]?.[Number(idxs)];
    if (!b) return null;
    const cem = data.places.find((p) => p.id === cemId);
    // 직함·설명은 로케일 번역(없으면 원본).
    const tx = data.placeDetail?.[cemId]?.extra?.[Number(idxs)];
    return { ...b, role: tx?.role || b.role, note: tx?.note || b.note, cemId, cemName: cem?.name ?? cemId, cemLat: cem?.lat ?? 0, cemLng: cem?.lng ?? 0, srcs: BURIED_SOURCE[cemId] ?? [] };
  })();
  const eventHi = useMemo(() => new Set(selEvent ? selEvent.people.map((x) => x.id) : []), [selEvent]);

  // 선택 인물 기준 1차/2차 관계망 (관계망 opacity·집중 모드용)
  const firstDeg = useMemo(() => {
    const s = new Set<string>();
    if (selPerson) for (const e of data.edges) {
      if (e.from === selPerson.id) s.add(e.to);
      else if (e.to === selPerson.id) s.add(e.from);
    }
    return s;
  }, [selPerson, data.edges]);
  const secondDeg = useMemo(() => {
    const s = new Set<string>();
    if (selPerson) for (const e of data.edges) {
      if (firstDeg.has(e.from) && e.to !== selPerson.id && !firstDeg.has(e.to)) s.add(e.to);
      if (firstDeg.has(e.to) && e.from !== selPerson.id && !firstDeg.has(e.from)) s.add(e.from);
    }
    return s;
  }, [selPerson, firstDeg, data.edges]);

  // what the map actually renders, by lens
  const mapPlaces = lens === "cemetery" ? cemeteries : visiblePlaces;
  const mapPeople = useMemo(() => {
    if (lens !== "cemetery") {
      const filtering = q !== "" || facetCount > 0;
      // 대표만 보기: 검색·필터 중이 아니면 대표 인물만. 단 선택 인물과 1·2차 관계망은 맥락상 포함.
      let out = visiblePeople.filter((p) => !featuredOnly || filtering || p.featured);
      if (selPerson) {
        const have = new Set(out.map((p) => p.id));
        for (const p of visiblePeople)
          if (!have.has(p.id) && (p.id === selPerson.id || firstDeg.has(p.id) || secondDeg.has(p.id))) out.push(p);
      }
      // 관계망 집중: 선택 인물 + 1·2차만 남김
      if (netFocus && selPerson) out = out.filter((p) => p.id === selPerson.id || firstDeg.has(p.id) || secondDeg.has(p.id));
      return out;
    }
    // 선택한 묘역(장소) 또는 선택한 인물이 안장된 묘역 기준으로 안장자 표시
    const cemName =
      selPlace && cemeteries.some((c) => c.id === selPlace.id)
        ? selPlace.name
        : selPerson?.burial || null;
    const base = cemName ? data.people.filter((p) => p.burial === cemName) : [];
    if (!selPerson) return base;
    // 인물 선택 시 본인과 관계망 인물도 포함해 아이콘·연결선이 보이도록
    const ids = new Set(base.map((p) => p.id));
    const out = [...base];
    if (!ids.has(selPerson.id)) { out.push(selPerson); ids.add(selPerson.id); }
    for (const e of data.edges) {
      const otherId = e.from === selPerson.id ? e.to : e.to === selPerson.id ? e.from : null;
      if (otherId && !ids.has(otherId)) {
        const op = data.people.find((p) => p.id === otherId);
        if (op) { out.push(op); ids.add(otherId); }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens, visiblePeople, selPlace, selPerson, cemeteries, data.people, data.edges, featuredOnly, netFocus, q, facetCount, firstDeg, secondDeg]);

  const personPos = useMemo(() => {
    const groups = new Map<string, MapPerson[]>();
    for (const p of mapPeople) {
      if (!groups.has(p.place)) groups.set(p.place, []);
      groups.get(p.place)!.push(p);
    }
    const pos = new Map<string, [number, number]>();
    for (const [, arr] of groups) {
      // 고증 좌표(실제 사역지)가 있는 인물은 그대로, 나머지만 거점 주변에 분산.
      const spread = arr.filter((p) => !PERSON_COORD[p.id]);
      arr.forEach((p) => {
        const fixed = PERSON_COORD[p.id];
        if (fixed) { pos.set(p.id, fixed); return; }
        pos.set(p.id, personLatLng([p.lat, p.lng], spread.indexOf(p), spread.length));
      });
    }
    return pos;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapPeople]);

  // relationships touching the selected person
  const relations = useMemo(() => {
    if (!selPerson) return [];
    return data.edges
      .filter((e) => e.from === selPerson.id || e.to === selPerson.id)
      .map((e) => {
        const outgoing = e.from === selPerson.id;
        const otherId = outgoing ? e.to : e.from;
        const other = data.people.find((p) => p.id === otherId);
        return other ? { ...e, other, outgoing } : null;
      })
      .filter(Boolean) as (typeof data.edges[number] & {
      other: MapPerson;
      outgoing: boolean;
    })[];
  }, [selPerson, data.edges, data.people]);

  const relatedIds = useMemo(() => new Set(relations.map((r) => r.other.id)), [relations]);

  // edges to draw (only between visible people)
  const visIds = useMemo(() => new Set(mapPeople.map((p) => p.id)), [mapPeople]);

  // ── 클러스터: 낮은 줌 + 미선택일 때 인물 마커를 지역 격자(~44km)로 묶는다 ──
  // 선택하거나 CLUSTER_Z 이상으로 줌인하면 개별 마커로 펼쳐진다(관계망 로직은 그대로).
  const CLUSTER_Z = 11;
  const peopleShown = !((lens === "people" || lens === "era") && !showPeople);
  const clusterOn = peopleShown && !selected && mapZoom < CLUSTER_Z;
  const clusters = useMemo(() => {
    if (!clusterOn) return [] as { id: string; lat: number; lng: number; count: number; label: string; ids: string[] }[];
    const CELL = 0.4; // ~44km 격자: 서울 메트로는 합치고 도시는 분리
    // 우세 '활동지'를 대표로: 라벨도 좌표도 그 활동지 기준(통계 숫자는 두지 않음).
    const groups = new Map<string, { ids: string[]; place: Record<string, number>; placeCoord: Record<string, [number, number]> }>();
    for (const p of mapPeople) {
      const ll = personPos.get(p.id);
      if (!ll) continue;
      const key = `${Math.round(ll[0] / CELL)}_${Math.round(ll[1] / CELL)}`;
      let g = groups.get(key);
      if (!g) { g = { ids: [], place: {}, placeCoord: {} }; groups.set(key, g); }
      g.ids.push(p.id);
      const pn = p.placeName || "활동지";
      g.place[pn] = (g.place[pn] ?? 0) + 1;
      if (!g.placeCoord[pn]) g.placeCoord[pn] = ll;
    }
    return [...groups.entries()].map(([key, g]) => {
      const top = Object.entries(g.place).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "활동지";
      const c = g.placeCoord[top];
      return { id: "cl_" + key, lat: c[0], lng: c[1], count: g.ids.length, label: top, ids: g.ids };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clusterOn, mapPeople, personPos]);

  const drawEdges = relations.filter((r) => visIds.has(r.other.id));
  // network lens: every relationship among visible people, drawn faintly
  const netOn = lens === "network" || showNetwork;
  const networkEdges = useMemo(
    () => (netOn ? data.edges.filter((e) => visIds.has(e.from) && visIds.has(e.to)) : []),
    [netOn, data.edges, visIds],
  );

  const coordOf = (id: string): [number, number] | null => {
    const ll = personPos.get(id);
    if (ll) return ll;
    const p = data.people.find((x) => x.id === id);
    return p ? [p.lat, p.lng] : null;
  };

  // camera focus: keep the activity area in frame; far (overseas) links stay
  // as off-screen markers rather than dragging the zoom way out.
  const FAR_TH = 3.4; // ~degrees; 만주·일본 fall outside this from 서울권
  const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // connected people (with positions) for the selected person
  const connected = useMemo(() => {
    if (!selPerson) return [];
    const s = coordOf(selPerson.id);
    return relations
      .filter((r) => visIds.has(r.other.id))
      .map((r) => {
        const ll = coordOf(r.other.id);
        return ll && s ? { id: r.other.id, name: r.other.name, place: r.other.placeName, lat: ll[0], lng: ll[1], far: dist(ll, s) >= FAR_TH } : null;
      })
      .filter(Boolean) as { id: string; name: string; place: string; lat: number; lng: number; far: boolean }[];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKeyBase()]);
  const farConnected = connected.filter((c) => c.far);

  const focusKey = `${selected?.kind ?? ""}:${selected?.id ?? ""}:${lens}`;
  function focusKeyBase() { return `${selected?.kind ?? ""}:${selected?.id ?? ""}:${lens}`; }
  const focusTargets = useMemo<[number, number][]>(() => {
    const pts: ([number, number] | null)[] = [];
    if (selPerson) {
      const s = coordOf(selPerson.id);
      pts.push(s);
      connected.forEach((c) => { if (!c.far) pts.push([c.lat, c.lng]); });
    } else if (selPlace) {
      pts.push([selPlace.lat, selPlace.lng]);
      const peeps = lens === "cemetery" ? buriedAt(selPlace.name) : data.people.filter((p) => p.place === selPlace.id);
      peeps.forEach((p) => pts.push(coordOf(p.id) ?? [p.lat, p.lng]));
    } else if (selEvent) {
      pts.push([selEvent.lat, selEvent.lng]);
      selEvent.people.forEach((x) => pts.push(coordOf(x.id)));
    } else if (selHeritage) {
      pts.push([selHeritage.lat, selHeritage.lng]);
    } else if (selBuried && selBuried.cemLat) {
      pts.push([selBuried.cemLat, selBuried.cemLng]);
    }
    return pts.filter((x): x is [number, number] => !!x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  const pill = (bg: string, color = "#fff8ec"): React.CSSProperties => ({
    background: bg, color, padding: "4px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 800,
  });

  // 상세 패널 위 리스트바: 대표만(기본) / 전체, 연도순. 선택 칩은 자동 스크롤.
  const peopleList = useMemo(
    () => [...data.people].filter((p) => listAll || p.featured).sort((a, b) => a.year - b.year),
    [data.people, listAll],
  );
  // 검색 중이면 전체에서 검색, 아니면 대표/전체 토글 목록
  const pickList = useMemo(
    () => (q ? [...data.people].filter((p) => matchPerson(p)) : peopleList).slice().sort((a, b) => a.year - b.year),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, peopleList, data.people],
  );
  const chipRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (pickerOpen) chipRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected, listAll, pickerOpen]);
  const renderPerson = (p: MapPerson, on: boolean) => (
    <button key={p.id} ref={on ? chipRef : undefined} onClick={() => setSelected({ kind: "person", id: p.id })} title={`${p.name} · ${p.org}`}
      style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", padding: "5px 9px 5px 5px", borderRadius: 11, border: `1px solid ${on ? "#9b3d2d" : "transparent"}`, background: on ? "#9b3d2d" : "transparent", color: on ? "#fff8ed" : "#4a3a28", cursor: "pointer" }}>
      {p.photo
        ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(p.photo)} alt="" style={{ flex: "0 0 auto", width: 30, height: 30, borderRadius: 99, objectFit: "cover" }} />
        : <span style={{ flex: "0 0 auto", width: 30, height: 30, borderRadius: 99, background: orgTint(p.org), display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 14 }}>{p.glyph}</span>}
      <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.25, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
        <span style={{ fontSize: 10.5, fontWeight: 600, opacity: on ? 0.85 : 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.org} · {p.year}</span>
      </span>
    </button>
  );

  // 좌측 리스트 칸은 연혁·묘역·관계망에서만 필요(평소엔 지도 넓게)
  // 필터를 걸면(인물/시대 렌즈) 우측 상세 패널에 매칭 인물 목록(활동 시기 포함)을 띄운다.
  const filterActive = facetCount > 0 && (lens === "people" || lens === "era");
  const showLeft = lens === "history" || lens === "cemetery";
  const hdr: React.CSSProperties = { fontSize: 11, fontWeight: 900, letterSpacing: ".1em", color: "#80603b", textTransform: "uppercase", marginBottom: 8 };

  return (
    <div
      className="atlas-warm"
      style={{
        height: "calc(100vh - 4rem)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        padding: 14,
        color: C.ink,
        fontFamily: "var(--font-body)",
        background: `radial-gradient(circle at 0 0, rgba(155,61,45,.10), transparent 30rem), linear-gradient(135deg,#f4ead6,#e6d4b4 55%,#f7efd9)`,
      }}
    >
      <style>{`
        .atlas-warm .leaflet-tile-pane{filter:sepia(.26) saturate(.9);}
        .atlas-warm .leaflet-fade-anim .leaflet-tile{will-change:opacity;}
        .atlas-warm .leaflet-zoom-anim .leaflet-zoom-animated{will-change:transform;}
        .atlas-warm .leaflet-container{background:${C.sea};font-family:var(--font-body);}
        /* 마우스 클릭 때의 파란 테두리는 지우되, 키보드(Tab)로 온 초점은 보이게 둔다. 국경 polygon은 항상 숨김. */
        .atlas-warm .leaflet-container:focus:not(:focus-visible),
        .atlas-warm .leaflet-interactive:focus:not(:focus-visible),
        .atlas-warm path.leaflet-interactive:focus,
        .atlas-warm .leaflet-pane svg *:focus{outline:none!important;}
        .atlas-warm .leaflet-marker-icon:focus-visible{outline:3px solid #9b3d2d!important;outline-offset:3px;border-radius:50%;}
        .atlas-warm .leaflet-container:focus-visible{outline:3px solid #9b3d2d!important;outline-offset:-3px;}
        .atlas-warm input[type=range]:focus-visible{outline:3px solid #9b3d2d;outline-offset:4px;}
        .atlas-warm .leaflet-control-attribution{background:rgba(40,26,14,.5)!important;color:rgba(255,248,236,.5)!important;font-size:9px!important;}
        .atlas-warm ::-webkit-scrollbar{width:9px;height:9px;}
        .atlas-warm ::-webkit-scrollbar-thumb{background:rgba(77,56,34,.22);border-radius:99px;}
        .atlas-warm input[type=range]{-webkit-appearance:none;height:9px;border-radius:99px;background:rgba(77,56,34,.2);outline:none;cursor:pointer;}
        .atlas-warm input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#9b3d2d;border:4px solid #fff8ec;cursor:pointer;box-shadow:0 2px 7px rgba(46,28,14,.45);}
        .atlas-warm input[type=range]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#9b3d2d;border:4px solid #fff8ec;cursor:pointer;}
        .atlas-warm .reltip{background:rgba(40,26,14,.9)!important;color:#fff8ec!important;border:none!important;font-weight:800!important;font-size:10px!important;padding:2px 8px!important;border-radius:99px!important;}
        .atlas-warm .reltip::before{display:none!important;}
        @media(max-width:1100px){.atlas-warm{height:auto!important;}.atlas-grid{grid-template-columns:1fr!important;}.atlas-grid>*{grid-column:auto!important;}}
        /* 폰: 지도 ↔ 상세를 맞바꿈(절대/고정 위치 없이). 패널 열리면 지도 숨기고 패널만 표시. */
        @media(max-width:820px){
          .atlas-warm{height:auto!important;}
          .atlas-grid{display:block!important;}
          .atlas-map{height:72vh!important;min-height:0!important;border-radius:14px!important;}
          .atlas-left,.atlas-right{border-radius:14px!important;}
          .atlas-grid[data-panel="1"] .atlas-map{display:none!important;}
        }
        .atlas-mback{display:none;}
        @media(max-width:820px){.atlas-mback{display:flex!important;position:sticky;top:0;}}
      `}</style>

      {/* ── FULL-WIDTH BAR: 연도(길게) · 검색 · 설정 ── */}
      <div style={{ flex: "0 0 auto", position: "relative", zIndex: 700, display: "flex", alignItems: "center", gap: 12, rowGap: 8, flexWrap: "wrap", background: C.panel, border: `1px solid ${C.line}`, borderRadius: 16, boxShadow: "0 6px 18px rgba(46,28,14,.1)", backdropFilter: "blur(8px)", padding: "9px 16px" }}>
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 14, color: snapshot ? "#9b3d2d" : C.muted, whiteSpace: "nowrap", minWidth: 46, textAlign: "center" }}>{snapshot ? (locale === "ko" ? `${year}년` : `${year}`) : T("전체", "All", "Бүгд")}</span>
        <div style={{ flex: 1, minWidth: 180, position: "relative", padding: "0 11px" }}>
          <input type="range" aria-label={T("연도", "Year", "Он")} aria-valuetext={locale === "ko" ? `${year}년` : String(year)} min={data.yearMin} max={data.yearMax} value={year} onChange={(e) => setYearSnapshot(Number(e.target.value))} style={{ width: "100%", display: "block" }} />
          <div style={{ position: "relative", height: 13 }}>
            {[1885, 1895, 1905, 1915, 1925, 1935, 1948, 1960].filter((y) => y >= data.yearMin && y <= data.yearMax).map((y) => {
              const left = ((y - data.yearMin) / (data.yearMax - data.yearMin)) * 100;
              const on = snapshot && Math.abs(year - y) < 4;
              return <button key={y} onClick={() => setYearSnapshot(y)} title={locale === "ko" ? `${y}년 시점` : `${y}`} style={{ position: "absolute", left: `${left}%`, transform: "translateX(-50%)", border: 0, background: "transparent", padding: 0, cursor: "pointer", fontSize: 10, fontWeight: 800, color: on ? "#9b3d2d" : C.faint }}>{y}</button>;
            })}
          </div>
        </div>
        {snapshot && <button onClick={() => setSnapshot(false)} style={{ border: `1px solid ${C.line}`, borderRadius: 99, padding: "4px 10px", background: "rgba(255,255,255,.7)", color: "#6b5e4b", cursor: "pointer", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{T("전체", "All", "Бүгд")}</button>}

        {/* 대표만 / 전체 인물 토글 */}
        <button onClick={() => setFeaturedOnly((v) => !v)} title={T("지도에 대표 선교사만 / 전체", "Featured only / all on map", "Зөвхөн төлөөлөл / бүгд")} style={{ flex: "0 0 auto", padding: "7px 11px", borderRadius: 10, border: `1px solid ${C.line}`, background: featuredOnly ? "#2f2419" : "rgba(255,255,255,.6)", color: featuredOnly ? "#fff8ed" : "#5f4d39", cursor: "pointer", fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>{featuredOnly ? T("★ 대표만", "★ Featured", "★ Төлөөлөл") : T("전체", "All", "Бүгд")}</button>

        {/* 유적지 레이어 토글은 지도 상단 레이어 묶음으로 이동(주요 거점·묘역·유적지) */}

        {/* 통합 필터(체크박스): 시대·교단·나라·사역·지역 + 관계망 집중 + 묘역 이동 */}
        <MenuBtn id="filter" label={T("필터", "Filter", "Шүүлт")} count={facetCount} openMenu={openMenu} setOpenMenu={setOpenMenu} mega>
          {/* 카테고리를 여러 열로 한눈에 펼침 — 각 축이 하나의 열. */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(155px, 1fr))", gap: "4px 14px", alignItems: "start" }}>
          {([
            [T("시대", "Era", "Үе"), "era", ERAS.map((e) => ({ key: e.key, label: e.label }))],
            [T("파송 교단", "Denomination", "Урсгал"), "denom", DENOM_LIST],
            [T("파송 나라", "Country", "Улс"), "country", COUNTRIES.map((c) => ({ key: c, label: c }))],
            [T("사역 분야", "Ministry", "Үйлчлэл"), "role", ROLE_LIST],
            [T("지역", "Region", "Бүс"), "region", REGIONS],
          ] as const).map(([title, axis, items]) => {
            const ax = axis as "era" | "denom" | "country" | "role" | "region";
            const isRadio = ax === "era"; // 시대는 단일 선택(라디오)
            const allKeys = items.map((it) => it.key);
            const allOn = allKeys.length > 0 && allKeys.every((k) => filters[ax].includes(k));
            const anyOn = filters[ax].length > 0;
            return (
            <div key={axis} style={{ marginBottom: 6, breakInside: "avoid" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "2px 6px 3px", borderBottom: `1px solid ${C.line}`, paddingBottom: 3 }}>
                <span style={hdr}>{title}</span>
                {isRadio
                  ? (anyOn && <button onClick={() => setFacet(ax, [])} style={{ border: 0, background: "transparent", color: "#9b3d2d", cursor: "pointer", fontSize: 10.5, fontWeight: 800 }}>{T("해제", "Clear", "Цэвэрлэх")}</button>)
                  : <button onClick={() => setFacet(ax, allOn ? [] : allKeys)} style={{ border: 0, background: "transparent", color: allOn ? "#9b3d2d" : "#80603b", cursor: "pointer", fontSize: 10.5, fontWeight: 800 }}>{allOn ? T("전체 해제", "Clear all", "Бүгдийг цэвэрлэх") : T("전체", "All", "Бүгд")}</button>}
              </div>
              {items.map((it) => {
                const on = filters[ax].includes(it.key);
                return (
                <FacetRow key={it.key} label={tl(locale, ax, it.key, it.label)} radio={isRadio} on={on}
                  onClick={() => {
                    if (isRadio) {
                      setFacet(ax, on ? [] : [it.key]); // 같은 항목 재클릭 시 해제, 아니면 그것만 선택
                      const e = ERAS.find((x) => x.key === it.key); if (!on && e) { setYear(Math.round((e.from + e.to) / 2)); setSnapshot(true); }
                    } else {
                      toggleFacet(ax, it.key);
                    }
                  }} />
              );})}
            </div>
          );})}
          {cemeteries.length > 0 && (
            <div style={{ marginBottom: 6, breakInside: "avoid" }}>
              <div style={{ ...hdr, margin: "2px 6px 3px", borderBottom: `1px solid ${C.line}`, paddingBottom: 3 }}>{T("선교 묘역 이동", "Go to a cemetery", "Оршуулгын газар руу")}</div>
              {cemeteries.map((c) => (
                <FacetRow key={c.id} label={c.name} on={selPlace?.id === c.id} onClick={() => { setSelected({ kind: "place", id: c.id }); setOpenMenu(null); }} />
              ))}
            </div>
          )}
          </div>
          <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 4, paddingTop: 6, display: "flex", gap: 6 }}>
            <button onClick={() => setNetFocus((v) => !v)} style={{ flex: 1, padding: "8px 6px", borderRadius: 9, border: `1px solid ${netFocus ? "#9b3d2d" : C.line}`, background: netFocus ? "#9b3d2d" : "rgba(255,255,255,.6)", color: netFocus ? "#fff8ed" : "#5f4d39", cursor: "pointer", fontSize: 11.5, fontWeight: 800 }}>{T("관계망 집중", "Focus network", "Сүлжээнд төвлөрөх")}</button>
            {facetCount > 0 && <button onClick={clearFilters} style={{ flex: "0 0 auto", padding: "8px 10px", borderRadius: 9, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.6)", color: "#9b3d2d", cursor: "pointer", fontSize: 11.5, fontWeight: 800 }}>{T("해제", "Clear", "Цэвэрлэх")}</button>}
          </div>
        </MenuBtn>

        {/* 검색 + 인물 목록 드롭다운(검색창 옆) — 열리면 바깥 클릭 전까지 유지 */}
        <div onMouseEnter={() => setPickerOpen(true)} onMouseLeave={() => setPickerOpen(false)} style={{ position: "relative", flex: "0 0 auto", display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ position: "relative", width: 184 }}>
            <Search size={14} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", opacity: 0.5 }} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setPickerOpen(true)} placeholder={T("선교사·소속·장소 검색…", "Search people, org, place…", "Хүн, байгууллага, газар хайх…")} style={{ width: "100%", border: `1px solid ${C.line}`, borderRadius: 11, padding: "8px 10px 8px 32px", fontSize: 13, background: "#fff8ec", color: C.ink, outline: "none" }} />
          </div>
          <button onClick={() => setPickerOpen((v) => !v)} title={T("선교사 목록", "Missionary list", "Номлогчдын жагсаалт")} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px 6px 6px", borderRadius: 10, border: `1px solid ${pickerOpen ? "#9b3d2d" : C.line}`, background: "rgba(255,255,255,.6)", color: "#5f4d39", cursor: "pointer", fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>
            {selPerson?.photo
              ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(selPerson.photo)} alt="" style={{ width: 22, height: 22, borderRadius: 99, objectFit: "cover" }} />
              : <span style={{ width: 22, height: 22, borderRadius: 99, background: selPerson ? orgTint(selPerson.org) : C.line, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 11 }}>{selPerson?.glyph ?? "≡"}</span>}
            {selPerson ? selPerson.name : T("선교사 목록", "Missionaries", "Номлогчид")}<span style={{ fontSize: 9, opacity: 0.7 }}>▾</span>
          </button>
          {pickerOpen && (
            // top을 버튼 바로 아래(틈 없이)로 두고, 위쪽 패딩으로 호버 브리지를 만들어 끊김 방지
            <div style={{ position: "absolute", top: "100%", right: 0, paddingTop: 8, width: 290, zIndex: 900 }}>
              <div style={{ background: "rgba(255,250,237,.99)", border: `1px solid ${C.line}`, borderRadius: 13, boxShadow: "0 14px 32px rgba(46,28,14,.24)", padding: 7 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "2px 6px 6px" }}>
                  <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".08em", color: "#80603b" }}>{q ? T(`검색 ${pickList.length}`, `Found ${pickList.length}`, `Олдсон ${pickList.length}`) : T(`선교사 ${pickList.length}명`, `${pickList.length} missionaries`, `${pickList.length} номлогч`)}{!q && <span style={{ fontWeight: 600, opacity: 0.7 }}> · {T("입국·활동 연도순", "by year", "оноор")}</span>}</span>
                  {!q && <button onClick={() => setListAll((v) => !v)} title={T("대표만 / 전체", "Featured / all", "Төлөөлөл / бүгд")} style={{ padding: "3px 9px", borderRadius: 99, border: `1px solid ${C.line}`, background: listAll ? "rgba(255,255,255,.7)" : "#2f2419", color: listAll ? "#5f4d39" : "#fff8ed", cursor: "pointer", fontSize: 10.5, fontWeight: 800 }}>{listAll ? T("전체", "All", "Бүгд") : T("★ 대표", "★ Featured", "★ Төлөөлөл")}</button>}
                </div>
                <div style={{ maxHeight: 320, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                  {pickList.map((p) => renderPerson(p, selPerson?.id === p.id))}
                  {/* 검색 시 유적·묘역도 결과에 포함 */}
                  {q && (() => {
                    const hm = HERITAGE.filter((h) => `${h.name} ${h.city} ${h.type}`.toLowerCase().includes(q)).slice(0, 8);
                    const cm = cemeteries.filter((c) => c.name.toLowerCase().includes(q));
                    if (!hm.length && !cm.length) return null;
                    return (
                      <>
                        <div style={{ ...hdr, margin: "8px 6px 2px" }}>{T("유적 · 묘역", "Heritage · Cemeteries", "Дурсгал · Оршуулга")}</div>
                        {cm.map((c) => (
                          <button key={c.id} onClick={() => setSelected({ kind: "place", id: c.id })} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", padding: "6px 7px", borderRadius: 10, border: 0, background: "transparent", cursor: "pointer", color: "#4a3a28" }}>
                            <span style={{ flex: "0 0 auto", width: 26, height: 26, borderRadius: 8, background: "#9b3d2d", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 13 }}>♰</span>
                            <span style={{ fontSize: 12.5, fontWeight: 800 }}>{c.name} <span style={{ color: C.muted, fontWeight: 600 }}>· {T("묘역", "cemetery", "оршуулга")}</span></span>
                          </button>
                        ))}
                        {hm.map((h) => (
                          <button key={h.id} onClick={() => { setShowHeritage(true); setSelected({ kind: "heritage", id: h.id }); }} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left", padding: "6px 7px", borderRadius: 10, border: 0, background: "transparent", cursor: "pointer", color: "#4a3a28" }}>
                            <span style={{ flex: "0 0 auto", width: 26, height: 26, borderRadius: 8, background: heritageStyle(h.type).color, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 13 }}>{heritageStyle(h.type).glyph}</span>
                            <span style={{ fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{hL(h).name} <span style={{ color: C.muted, fontWeight: 600 }}>· {hL(h).city}</span></span>
                          </button>
                        ))}
                      </>
                    );
                  })()}
                  {pickList.length === 0 && !q && <span style={{ padding: "10px 8px", color: C.muted, fontSize: 12.5 }}>{T("목록이 없습니다", "No items", "Жагсаалт алга")}</span>}
                  {q && pickList.length === 0 && HERITAGE.filter((h) => `${h.name} ${h.city}`.toLowerCase().includes(q)).length === 0 && cemeteries.filter((c) => c.name.toLowerCase().includes(q)).length === 0 && <span style={{ padding: "10px 8px", color: C.muted, fontSize: 12.5 }}>{T("검색 결과가 없습니다", "No results", "Үр дүн алга")}</span>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── GRID: left · map · right ── */}
      <div className="atlas-grid" data-panel={(showLeft && leftOpen) || rightOpen ? "1" : "0"} style={{ flex: 1, minHeight: 0, minWidth: 0, display: "grid", gridTemplateColumns: `${showLeft && leftOpen ? "minmax(248px,300px)" : "0px"} minmax(0,1fr) ${rightOpen ? "minmax(320px,384px)" : "0px"}`, gap: 14, transition: "grid-template-columns .28s ease" }}>

      {/* ── LEFT: lens-specific list (연혁·묘역·관계망에서만) ── */}
      <aside className="atlas-left" style={{ gridColumn: 1, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 24, padding: 16, display: showLeft && leftOpen ? "flex" : "none", flexDirection: "column", gap: 14, minHeight: 0, position: "relative", backdropFilter: "blur(12px)", boxShadow: "0 18px 50px rgba(38,25,10,.12)" }}>
        <button className="atlas-mback" onClick={() => setLeftOpen(false)} style={{ alignItems: "center", gap: 6, width: "100%", padding: "11px 14px", margin: "-16px -16px 4px", border: 0, borderBottom: `1px solid ${C.line}`, borderRadius: "14px 14px 0 0", background: "#2f2419", color: "#fff8ed", cursor: "pointer", fontSize: 13.5, fontWeight: 800 }}>
          <ArrowRight size={16} style={{ transform: "rotate(180deg)" }} /> {T("지도로 돌아가기", "Back to map", "Газрын зураг руу буцах")}
        </button>
        <button onClick={() => setLeftOpen(false)} title={T("접기", "Collapse", "Хураах")} style={{ position: "absolute", top: 12, right: 12, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 9, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.6)", color: "#6b5e4b", cursor: "pointer", zIndex: 5 }}>
          <PanelLeftClose size={16} />
        </button>

        {lens === "history" && (
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 2 }}>
            <div style={hdr}>{T("선교 연혁", "Mission Timeline", "Номлолын он дараалал")}</div>
            <div style={{ position: "relative", paddingLeft: 14 }}>
              <div style={{ position: "absolute", left: 4, top: 6, bottom: 8, width: 2, background: "linear-gradient(#77624b,#1f6f8b,#bf6b22)", opacity: 0.35 }} />
              {data.events.map((ev, i) => {
                const on = selEvent === ev;
                return (
                  <button key={i} onClick={() => setSelected({ kind: "event", id: String(i) })} style={{ position: "relative", display: "block", width: "100%", textAlign: "left", border: 0, background: on ? "rgba(155,61,45,.08)" : "transparent", borderRadius: 12, padding: "9px 10px 9px 14px", cursor: "pointer" }}>
                    <span style={{ position: "absolute", left: -12, top: 14, width: 10, height: 10, borderRadius: 99, background: on ? "#9b3d2d" : "#bf6b22", boxShadow: "0 0 0 4px rgba(255,251,242,.85)" }} />
                    <span style={{ display: "block", fontFamily: "var(--font-display)", fontSize: 13.5, fontWeight: 900, color: on ? "#9b3d2d" : "#3f3022" }}>{ev.year} · {ev.title}</span>
                    <span style={{ display: "block", marginTop: 2, fontSize: 11.5, color: C.muted }}>{ev.placeName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}


        {lens === "cemetery" && (
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 2 }}>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".1em", color: "#80603b", textTransform: "uppercase", marginBottom: 8 }}>{T("선교묘역", "Cemeteries", "Оршуулгын газар")}</div>
            <div style={{ display: "grid", gap: 8 }}>
              {cemeteries.map((c) => {
                const on = selPlace?.id === c.id;
                const n = buriedAt(c.name).length + (BURIED_EXTRA[c.id]?.length ?? 0);
                return (
                  <button key={c.id} onClick={() => setSelected({ kind: "place", id: c.id })} style={{ border: `1px solid ${on ? "#9b3d2d" : C.line}`, borderRadius: 14, padding: "12px 13px", background: on ? "#2f2419" : "rgba(255,255,255,.55)", color: on ? "#fff8ed" : "#3f3022", cursor: "pointer", textAlign: "left" }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 900 }}>🪦 {c.name}</span>
                    <span style={{ display: "block", marginTop: 3, fontSize: 11.5, color: on ? "rgba(255,248,236,.7)" : C.muted }}>{T(`안장 인물 ${n}명`, `${n} buried`, `${n} оршуулсан`)}</span>
                  </button>
                );
              })}
              {!cemeteries.length && <p style={{ fontSize: 12.5, color: C.muted }}>{T("기록된 묘역이 없습니다.", "No cemeteries recorded.", "Бүртгэгдсэн оршуулга алга.")}</p>}
            </div>
          </div>
        )}

      </aside>

      {/* ── CENTER: map ── */}
      <section className="atlas-map" style={{ gridColumn: 2, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 24, overflow: "hidden", minHeight: 420, position: "relative", boxShadow: "0 18px 50px rgba(38,25,10,.12)" }}>
        <div style={{ position: "absolute", inset: 14, borderRadius: 18, overflow: "hidden", border: `1px solid ${C.line}` }}>
          <MapContainer center={[38.4, 127.5]} zoom={6} minZoom={4} maxZoom={18} zoomControl={false} scrollWheelZoom={false} zoomSnap={0} zoomDelta={0.6} zoomAnimationThreshold={4} style={{ height: "100%", width: "100%" }}>
            <SmoothWheelZoom />
            {/* 배경 지도 — CARTO Voyager는 키 없는 무료 타일 제공을 중단했다(모든 줌에서 "API KEY
                REQUIRED" 워터마크 PNG를 404가 아닌 200으로 응답). 그 응급조치로 들어왔던 OSM 표준
                타일(c47a3cf, 판 #4105)은 지명을 OSM `name` 태그 그대로 그려 중국은 한자, 일본은
                가나, 한국은 한글로 섞여 나왔다. 그래서 키가 필요 없고 지명이 영문으로 통일되는
                Esri 라이트 그레이 캔버스로 교체 — 바탕 + 지명을 두 겹으로 올린다.
                실제 타일은 z13까지만 존재하므로(그 위는 "Map data not yet available" 회색판)
                maxNativeZoom=13으로 묶고 그 이상은 확대 렌더시킨다. */}
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
              attribution="&copy; Esri &mdash; Esri, DeLorme, NAVTEQ"
              maxZoom={19}
              maxNativeZoom={13}
            />
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
              maxNativeZoom={13}
            />
            <HistoricalOverlay year={year} on={showGeo} />
            <MapPanes />
            <MapBinder mapRef={mapRef} viewRef={viewRef} />
            <ZoomLevel onZoom={setMapZoom} />
            <InvalidateOnResize deps={[leftOpen, rightOpen]} />
            <MapControls locale={locale} />
            <FitToSelection targets={focusTargets} focusKey={focusKey} fit={fit} skipFirst skipRef={skipFitRef} />
            <OffscreenIndicators targets={farConnected} origin={selPerson ? coordOf(selPerson.id) : null} onPick={(id) => setSelected({ kind: "person", id })} />

            {networkEdges.map((e, i) => {
              const a = coordOf(e.from);
              const b = coordOf(e.to);
              if (!a || !b) return null;
              const lit = selPerson && (e.from === selPerson.id || e.to === selPerson.id);
              return (
                <Polyline key={"n" + i} positions={[a, b]} pathOptions={{ color: e.color, weight: lit ? 3 : 1.5, opacity: lit ? 0.9 : 0.3, dashArray: e.dash ?? undefined }} />
              );
            })}

            {drawEdges.map((e, i) => {
              const a = coordOf(selPerson!.id);
              const b = coordOf(e.other.id);
              if (!a || !b) return null;
              return (
                <Polyline key={i} positions={[a, b]} pathOptions={{ color: e.color, weight: 3, opacity: 0.9, dashArray: e.dash ?? undefined }}>
                  <Tooltip className="reltip" direction="center">{e.outgoing ? `${selPerson!.name} → ${e.other.name}` : `${e.other.name} → ${selPerson!.name}`} · {e.note}</Tooltip>
                </Polyline>
              );
            })}

            {/* 관계 방향·내용: 부드러운 화살표 + 라벨을 연결선 중앙에 */}
            {drawEdges.map((e, i) => {
              const a = coordOf(selPerson!.id);
              const b = coordOf(e.other.id);
              if (!a || !b) return null;
              const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
              // 방향이 있는 관계(영향·준비·계승)는 from→to로, 그 외엔 본인→상대 기준 라벨만
              const fromLL = e.directional ? (e.outgoing ? a : b) : a;
              const toLL = e.directional ? (e.outgoing ? b : a) : b;
              return (
                <Marker key={"a" + i} position={mid} interactive={false} icon={arrowIcon(bearingDeg(fromLL, toLL), e.color, e.label)} zIndexOffset={1100} />
              );
            })}

            {mapPlaces.map((p) => {
              // 레이어 토글: 묘역/거점 마커 표시 여부(묘역 렌즈 자체에서는 항상 표시).
              if (lens !== "cemetery") {
                const isCem = cemeteryIds.has(p.id);
                if (isCem ? !showCemeteries : !showStations) return null;
              }
              const sel = (selected?.kind === "place" && selected.id === p.id) || (!!selEvent && selEvent.placeId === p.id);
              // 거점·묘역 마커는 토글로만 표시/숨김 — 인물 선택과 무관하게 항상 또렷(흐려지지 않음).
              return (
                <Marker key={p.id} title={p.name} position={[p.lat, p.lng]} pane={sel ? "selectedPane" : "placesPane"} icon={placeIcon(p, sel, false, markerScale, showLabels)} eventHandlers={{ click: () => setSelected({ kind: "place", id: p.id }) }} />
              );
            })}

            {/* 선교 유적지 레이어 — 메뉴/토글로 켤 때만(또는 특정 유적 선택 시) 표시 */}
            {(lens === "people" || lens === "era") && (showHeritage || selected?.kind === "heritage") && HERITAGE.map((h) => {
              const sel = selected?.kind === "heritage" && selected.id === h.id;
              // 유적지도 토글로만 표시 — 선택된 유적만 강조하고 나머지는 흐리지 않고 또렷하게.
              return (
                <Marker key={h.id} title={h.name} position={[h.lat, h.lng]} pane={sel ? "selectedPane" : "heritagePane"} icon={heritageIcon(h, sel, false)} zIndexOffset={sel ? 800 : 0} eventHandlers={{ click: () => setSelected({ kind: "heritage", id: h.id }) }} />
              );
            })}

            {!peopleShown ? null : clusterOn
              ? clusters.flatMap((cl) => {
                  // 단독(1명)은 묶지 않고 개별 마커로, 2명 이상만 묶음 배지로.
                  if (cl.count === 1) {
                    const p = mapPeople.find((x) => x.id === cl.ids[0]);
                    const ll = p && personPos.get(p.id);
                    return p && ll ? [<Marker key={p.id} title={p.name} position={ll} pane="peoplePane" icon={personIcon(p, false, 1, false, markerScale, showLabels, colorPhoto)} eventHandlers={{ click: () => setSelected({ kind: "person", id: p.id }) }} />] : [];
                  }
                  // 펼친 클러스터: 인물들을 중심 주위로 부채꼴 배치(다리선 + 개별 마커) + 중심에 접기 배지.
                  if (spiderId === cl.id) {
                    const center: [number, number] = [cl.lat, cl.lng];
                    const fan = spiderPositions(center, cl.count);
                    const out: React.ReactElement[] = [];
                    cl.ids.forEach((id, i) => {
                      const p = mapPeople.find((x) => x.id === id);
                      const pos = fan[i];
                      if (!p || !pos) return;
                      out.push(<Polyline key={`leg-${cl.id}-${id}`} positions={[center, pos]} pane="peoplePane" pathOptions={{ color: "#7a4a2e", weight: 1.5, opacity: 0.5 }} interactive={false} />);
                      out.push(<Marker key={`sp-${id}`} title={p.name} position={pos} pane="peoplePane" icon={personIcon(p, false, 1, false, markerScale, showLabels, colorPhoto)} zIndexOffset={120} eventHandlers={{ click: () => setSelected({ kind: "person", id: p.id }) }} />);
                    });
                    out.push(<Marker key={`${cl.id}-hub`} title={T("묶음 접기", "Collapse group", "Бүлгийг хураах")} position={center} pane="peoplePane" icon={clusterIcon("✕", "#9b3d2d")} zIndexOffset={140} eventHandlers={{ click: () => setSpiderId(null) }} />);
                    return out;
                  }
                  return [
                    <Marker
                      key={cl.id}
                      title={cl.label}
                      position={[cl.lat, cl.lng]}
                      pane="peoplePane"
                      icon={clusterIcon(cl.label, "#7a4a2e")}
                      zIndexOffset={60}
                      eventHandlers={{ click: () => setSpiderId(cl.id) }}
                    />,
                  ];
                })
              : mapPeople.map((p) => {
                  const ll = personPos.get(p.id);
                  if (!ll) return null;
                  const sel = selected?.kind === "person" && selected.id === p.id;
                  const first = relatedIds.has(p.id) || eventHi.has(p.id);
                  const second = secondDeg.has(p.id);
                  const dimActive = !!selPerson || !!selEvent;
                  // 투명도는 '특정 선교사(또는 사건) 클릭 시 관계망에서 제외된 인물'에만 적용.
                  // 그 외(미선택·랜딩)에는 토글로 보이는 모든 인물을 또렷하게(활성) 표시.
                  const opacity = !dimActive ? 1 : sel || first ? 1 : 0.22;
                  return (
                    <Marker key={p.id} title={p.name} position={ll} pane={sel ? "selectedPane" : "peoplePane"} icon={personIcon(p, sel, opacity, first, markerScale, showLabels, colorPhoto)} zIndexOffset={sel ? 1000 : first ? 300 : second ? 150 : 0} eventHandlers={{ click: () => setSelected({ kind: "person", id: p.id }) }} />
                  );
                })}
          </MapContainer>
        </div>

        {/* 정세 토글 + 레이어 토글을 한 열로(너비 동일, stretch) */}
        <div style={{ position: "absolute", left: 24, top: 24, zIndex: 500, display: "flex", flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <button onClick={() => setShowGeo((v) => !v)} title={T("시대별 정세(역사 국경) 표시", "Show historical borders", "Түүхэн хил хязгаар харуулах")} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 11px", borderRadius: 11, border: `1px solid ${showGeo ? "#9b3d2d" : "rgba(255,255,255,.2)"}`, background: showGeo ? "#9b3d2d" : "rgba(40,26,14,.78)", color: "#fff8ec", cursor: "pointer", fontSize: 11.5, fontWeight: 800, whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 10, opacity: 0.85 }}>{showGeo ? "●" : "○"}</span> 🗺 {T("정세", "Borders", "Хил")} {showGeo ? "ON" : "OFF"}
          </button>
          {(lens === "people" || lens === "era") && ([
            { on: showPeople, set: setShowPeople, label: `👤 ${T("선교사", "People", "Хүмүүс")}`, color: "#3f6f8f", title: T("선교사(인물) 마커 표시", "Show missionary markers", "Номлогчийн тэмдэг") },
            { on: showStations, set: setShowStations, label: `⚓ ${T("주요 거점", "Stations", "Төвүүд")}`, color: "#bf6b22", title: T("항구·선교부 등 주요 거점 마커 표시", "Show ports/stations", "Боомт·төвийн тэмдэг") },
            { on: showCemeteries, set: setShowCemeteries, label: `♰ ${T("선교 묘역", "Cemeteries", "Оршуулга")}`, color: "#9b3d2d", title: T("선교사 묘역 마커 표시", "Show cemetery markers", "Оршуулгын тэмдэг") },
            { on: showHeritage, set: setShowHeritage, label: `⛪ ${T("선교 유적지", "Heritage", "Дурсгал")}`, color: "#7a4a9e", title: T("교회·학교·병원 등 선교 유적지 표시", "Show heritage sites", "Дурсгалт газрууд") },
            { on: showNetwork, set: setShowNetwork, label: `🕸 ${T("관계망", "Network", "Сүлжээ")}`, color: "#5a3f72", title: T("인물 간 관계선 표시", "Show relationship lines", "Харилцааны шугам") },
          ] as const).map((t) => (
            <button key={t.label} onClick={() => t.set((v: boolean) => !v)} title={t.title}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 11px", borderRadius: 11, border: `1px solid ${t.on ? t.color : "rgba(255,255,255,.2)"}`, background: t.on ? t.color : "rgba(40,26,14,.7)", color: "#fff8ec", cursor: "pointer", fontSize: 11.5, fontWeight: 800, opacity: t.on ? 1 : 0.62, whiteSpace: "nowrap" }}>
              <span style={{ fontSize: 10, opacity: 0.85 }}>{t.on ? "●" : "○"}</span> {t.label}
            </button>
          ))}
        </div>

        {/* 정세 설명(연도·시대) — 지도 상단 중앙 */}
        {showGeo && (
          <div style={{ position: "absolute", top: 24, left: "50%", transform: "translateX(-50%)", zIndex: 500, display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.25, background: "rgba(40,26,14,.82)", color: "#fff8ec", padding: "7px 14px", borderRadius: 11, fontSize: 12.5, fontWeight: 800, textAlign: "center", pointerEvents: "none" }}>
            <span>{snapshot ? (locale === "ko" ? `${year}년` : `${year}`) : (locale === "ko" ? `${nearestGeoYear(year)}년경` : `c.${nearestGeoYear(year)}`)} · {koreaEra(year, locale)}</span>
            <span style={{ fontSize: 9.5, fontWeight: 600, opacity: 0.7 }}>{T("경계", "Borders", "Хил")}: historical-basemaps (ODbL)</span>
          </div>
        )}

        {/* 관계 유형 범례 — 지도 안 작은 오버레이(관계망 켤 때) */}
        {netOn && (
          <div style={{ position: "absolute", right: 24, bottom: 24, zIndex: 500, background: "rgba(40,26,14,.82)", color: "#fff8ec", padding: "8px 11px", borderRadius: 11, maxWidth: 210, backdropFilter: "blur(4px)" }}>
            <div style={{ fontSize: 9.5, fontWeight: 900, letterSpacing: ".1em", textTransform: "uppercase", opacity: 0.7, marginBottom: 6 }}>{T("관계 유형", "Relationship types", "Харилцааны төрөл")}</div>
            <div style={{ display: "grid", gap: 5 }}>
              {data.relTypes.map((l) => (
                <div key={l.key} style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <svg width="22" height="6" style={{ flex: "0 0 auto" }}><line x1="0" y1="3" x2="22" y2="3" stroke={l.color} strokeWidth="3" strokeDasharray={l.dash ?? undefined} /></svg>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>{l.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ position: "absolute", left: 26, bottom: 26, right: 26, display: "flex", justifyContent: "space-between", alignItems: "flex-end", pointerEvents: "none", gap: 12 }}>
          <span style={{ fontSize: 11.5, color: "#fff8ec", background: "rgba(40,26,14,.7)", padding: "5px 10px", borderRadius: 999, fontWeight: 700 }}>
            {lens === "cemetery" ? T("묘역을 클릭하면 그곳에 안장된 선교사가 나타납니다", "Click a cemetery to see who is buried there", "Оршуулга дээр дарж тэндхийн номлогчдыг үзнэ") : lens === "network" ? T("인물 간 관계가 지도 위에 모두 드러납니다", "All relationships appear on the map", "Бүх харилцаа газрын зураг дээр гарна") : lens === "era" ? T("연도 슬라이더로 시대의 흐름을 따라가 보세요", "Use the year slider to follow the eras", "Он жилийн гулсуураар үеүүдийг дагана уу") : T("인물을 클릭하면 연관된 선교사가 함께 밝아집니다", "Click a person to light up their connections", "Хүн дээр дарвал холбоотнууд нь гэрэлтэнэ")}
          </span>
        </div>

        {showLeft && !leftOpen && (
          <button onClick={() => setLeftOpen(true)} title={T("목록 펼치기", "Open list", "Жагсаалт нээх")} style={{ position: "absolute", top: 24, left: 24, display: "flex", alignItems: "center", gap: 6, padding: "8px 11px", borderRadius: 12, border: "1px solid rgba(255,255,255,.2)", background: "rgba(40,26,14,.78)", color: "#fff8ec", cursor: "pointer", fontSize: 12.5, fontWeight: 800, zIndex: 500 }}>
            <PanelLeftOpen size={16} /> {lens === "history" ? T("연혁", "Timeline", "Он дараалал") : lens === "cemetery" ? T("묘역", "Cemeteries", "Оршуулга") : T("목록", "List", "Жагсаалт")}
          </button>
        )}
        {!rightOpen && (
          <button onClick={() => setRightOpen(true)} title={T("상세 펼치기", "Open details", "Дэлгэрэнгүй нээх")} style={{ position: "absolute", top: 24, right: 24, display: "flex", alignItems: "center", gap: 6, padding: "8px 11px", borderRadius: 12, border: "1px solid rgba(255,255,255,.2)", background: "rgba(40,26,14,.78)", color: "#fff8ec", cursor: "pointer", fontSize: 12.5, fontWeight: 800, zIndex: 500 }}>
            {T("상세", "Details", "Дэлгэрэнгүй")} <PanelRightOpen size={16} />
          </button>
        )}
      </section>

      {/* ── RIGHT: detail + relationships ── */}
      <article className="atlas-right" style={{ gridColumn: 3, minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 24, overflow: "hidden", display: rightOpen ? "flex" : "none", flexDirection: "column", minHeight: 0, position: "relative", boxShadow: "0 18px 50px rgba(38,25,10,.12)" }}>
        {/* 모바일 전용: 지도로 돌아가기 */}
        <button className="atlas-mback" onClick={() => setRightOpen(false)} style={{ flex: "0 0 auto", alignItems: "center", gap: 6, width: "100%", padding: "11px 14px", border: 0, borderBottom: `1px solid ${C.line}`, background: "#2f2419", color: "#fff8ed", cursor: "pointer", fontSize: 13.5, fontWeight: 800, zIndex: 13 }}>
          <ArrowRight size={16} style={{ transform: "rotate(180deg)" }} /> {T("지도로 돌아가기", "Back to map", "Газрын зураг руу буцах")}
        </button>
        {(selPerson || selPlace || selEvent || selHeritage || selBuried) && (
          <button onClick={goBack} title={T("이전 선택으로", "Back", "Буцах")} style={{ flex: "0 0 auto", display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "8px 120px 8px 14px", borderBottom: `1px solid ${C.line}`, background: "rgba(255,255,255,.6)", color: "#5f4d39", cursor: "pointer", fontSize: 12.5, fontWeight: 800, textAlign: "left", position: "relative", zIndex: 11 }}>
            <ArrowRight size={14} style={{ transform: "rotate(180deg)" }} /> {T("뒤로", "Back", "Буцах")}
          </button>
        )}
        {(selPerson || selPlace || selHeritage || selBuried) && (
          <button onClick={doShare} title={shared ? T("링크 복사됨", "Link copied", "Холбоос хуулсан") : T("이 화면 링크 복사", "Copy link to this view", "Энэ дэлгэцийн холбоос хуулах")} style={{ position: "absolute", top: 12, right: 48, height: 30, display: "flex", alignItems: "center", gap: 5, padding: "0 9px", borderRadius: 9, border: "1px solid rgba(255,255,255,.25)", background: shared ? "rgba(58,120,74,.92)" : "rgba(40,26,14,.45)", color: "#fff8ec", cursor: "pointer", fontSize: 11.5, fontWeight: 800, zIndex: 12, transition: "background .2s" }}>
            {shared ? <Check size={15} /> : <Share2 size={15} />}{shared ? T("복사됨", "Copied", "Хуулсан") : T("공유", "Share", "Хуваалцах")}
          </button>
        )}
        <button onClick={() => setRightOpen(false)} title="상세 접기" style={{ position: "absolute", top: 12, right: 12, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 9, border: "1px solid rgba(255,255,255,.25)", background: "rgba(40,26,14,.45)", color: "#fff8ec", cursor: "pointer", zIndex: 12 }}>
          <PanelRightClose size={16} />
        </button>

        {selEvent && (
          <>
            <div style={{ background: "linear-gradient(145deg,#2e2218,#5f3928)", color: "#fff8eb", padding: "22px 22px 20px" }}>
              <span style={pill("rgba(191,107,34,.85)")}>{selEvent.year}{locale === "ko" ? "년 · " : " · "}{T("선교 연혁", "Mission timeline", "Номлолын он дараалал")}</span>
              <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 25, margin: "12px 0 4px", letterSpacing: "-.03em" }}>{selEvent.title}</h2>
              <button onClick={() => setSelected({ kind: "place", id: selEvent.placeId })} style={{ ...pill("rgba(255,255,255,.14)"), border: 0, cursor: "pointer", marginTop: 4 }}>⚓ {selEvent.placeName}</button>
            </div>
            <div style={{ padding: "18px 20px 24px", overflowY: "auto" }}>
              <section style={{ padding: 15, background: "#fff9ee", border: `1px solid ${C.line}`, borderRadius: 18, marginBottom: 14 }}>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.75, color: "#594935" }}>{selEvent.desc}</p>
              </section>
              {selEvent.people.length > 0 && (
                <section>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 10px", color: "#3e2c1d" }}>{T("관련 인물", "Related people", "Холбоотой хүмүүс")}</h3>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {selEvent.people.map((x) => {
                      const pp = data.people.find((p) => p.id === x.id);
                      return (
                        <button key={x.id} onClick={() => setSelected({ kind: "person", id: x.id })} style={{ ...pill("rgba(135,93,167,.12)", "#5a3f72"), border: `1px solid ${C.line}`, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {pp?.photo ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(pp.photo)} alt="" style={{ width: 18, height: 18, borderRadius: 99, objectFit: "cover" }} /> : <span>{pp?.glyph ?? "·"}</span>} {x.name}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
              <p style={{ marginTop: 14, fontSize: 11.5, color: C.faint }}>{T("연혁 목록에서 다른 사건을 선택하면 지도가 그 장소로 이동합니다.", "Pick another event from the timeline list to move the map there.", "Он дарааллын жагсаалтаас өөр үйл явдал сонгоход газрын зураг тийш шилжинэ.")}</p>
            </div>
          </>
        )}

        {selPlace && (
          <>
            <div style={{ background: "linear-gradient(145deg,#2e2218,#5f3928)", color: "#fff8eb", padding: "22px 22px 20px" }}>
              <span style={pill(`${CAT_COLOR[selPlace.cat]}`)}>{selPlace.catLabel}</span>
              <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 26, margin: "14px 0 4px", letterSpacing: "-.03em" }}>{selPlace.name}</h2>
              <p style={{ margin: 0, fontSize: 13, color: "rgba(255,248,235,.82)", lineHeight: 1.5 }}>{selPlace.year}{locale === "ko" ? "년 · " : " · "}{T("지도 위 거점", "Place on the map", "Газрын зураг дээрх цэг")}</p>
            </div>
            <div style={{ padding: "18px 20px 24px", overflowY: "auto" }}>
              <section style={{ padding: 15, background: "#fff9ee", border: `1px solid ${C.line}`, borderRadius: 18, marginBottom: 14 }}>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "#594935" }}>{selPlace.summary}</p>
              </section>
              {selPlace.sub && (
                <section>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 10px", color: "#3e2c1d" }}>{T("이곳의 기관", "Institutions here", "Энд байх байгууллагууд")}</h3>
                  <ul style={{ display: "grid", gap: 7, margin: 0, padding: 0, listStyle: "none" }}>
                    {selPlace.sub.map((s, i) => (
                      <li key={i} style={{ padding: "10px 12px", borderRadius: 13, background: "rgba(255,255,255,.5)", border: `1px solid ${C.line}` }}>
                        <span style={{ fontSize: 13, fontWeight: 800, color: "#3e2c1d" }}>{s.name}</span>
                        <span style={{ display: "block", fontSize: 12, color: C.muted }}>{s.note}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {(() => {
                // 묘역 여부는 lens 가 아니라 '안장 데이터'로 판단 → 헤더 드롭다운으로 와도 안장자 표시
                const buried = buriedAt(selPlace.name);
                const extra = BURIED_EXTRA[selPlace.id] ?? [];
                const pdx = data.placeDetail?.[selPlace.id];
                const isCem = buried.length > 0 || extra.length > 0;
                const list = isCem ? buried : data.people.filter((p) => p.place === selPlace.id);
                const total = pdx?.total ?? BURIED_TOTAL[selPlace.id];
                const srcs = BURIED_SOURCE[selPlace.id] ?? [];
                if (!isCem && list.length === 0) {
                  return <section style={{ marginTop: 14 }}><p style={{ margin: 0, fontSize: 12.5, color: C.muted }}>{T("기록된 인물이 없습니다.", "No people recorded.", "Бүртгэгдсэн хүн алга.")}</p></section>;
                }
                return (
                  <section style={{ marginTop: 14 }}>
                    <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 4px", color: "#3e2c1d" }}>
                      {isCem ? T(`안장 선교사 ${buried.length + extra.length}명`, `${buried.length + extra.length} buried here`, `Энд оршуулсан ${buried.length + extra.length}`) : T("이곳의 인물", "People here", "Эндхийн хүмүүс")}
                    </h3>
                    {total && <p style={{ margin: "0 0 10px", fontSize: 11.5, color: C.muted }}>{total}</p>}
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {/* 본 자료실 개별 수록 인물(클릭 시 상세) */}
                      {list.map((p) => (
                        <button key={p.id} onClick={() => setSelected({ kind: "person", id: p.id })}
                          style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", padding: "6px 8px", borderRadius: 12, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.55)", cursor: "pointer" }}>
                          {p.photo
                            ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(p.photo)} alt="" style={{ flex: "0 0 auto", width: 34, height: 34, borderRadius: 99, objectFit: "cover" }} />
                            : <span style={{ flex: "0 0 auto", width: 34, height: 34, borderRadius: 99, background: orgTint(p.org), display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 15 }}>{p.glyph}</span>}
                          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.3, minWidth: 0 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 800, color: "#3e2c1d" }}>{p.name}</span>
                            <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[p.org, p.life ? `${p.life}${ageFromLife(p.life) ? ` (${locale === "ko" ? "향년 " : ""}${ageFromLife(p.life)})` : ""}` : ""].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      ))}
                      {/* 추가 안장자 명단 — 클릭 시 상세 카드 */}
                      {extra.map((b, i) => (
                        <button key={`x${i}`} onClick={() => setSelected({ kind: "buried", id: `${selPlace.id}::${i}` })}
                          style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", padding: "6px 8px", borderRadius: 12, border: `1px dashed ${C.line}`, background: "rgba(255,255,255,.35)", cursor: "pointer" }}>
                          {b.photo
                            ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(b.photo)} alt="" style={{ flex: "0 0 auto", width: 34, height: 34, borderRadius: 99, objectFit: "cover" }} />
                            : <span style={{ flex: "0 0 auto", width: 34, height: 34, borderRadius: 99, background: "rgba(120,100,80,.18)", display: "flex", alignItems: "center", justifyContent: "center", color: "#6b5e4b", fontSize: 13, fontWeight: 800 }}>✝</span>}
                          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.3, minWidth: 0 }}>
                            <span style={{ fontSize: 13, fontWeight: 800, color: "#3e2c1d" }}>{(locale === "ko" ? (b.nameKo || b.nameEn) : (b.nameEn || b.nameKo))}{b.uncertain && <span style={{ color: C.faint, fontWeight: 600 }}> ?</span>}</span>
                            <span style={{ fontSize: 10.5, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[locale === "ko" ? (b.nameKo && b.nameEn) : "", b.life ? `${b.life}${ageFromLife(b.life) ? ` (${locale === "ko" ? "향년 " : ""}${ageFromLife(b.life)})` : ""}` : "", (pdx?.extra?.[i]?.role || b.role)].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                    {srcs.length > 0 && (
                      <p style={{ margin: "8px 0 0", fontSize: 10.5, color: C.faint, lineHeight: 1.5 }}>{T("안장자 명단 출처", "Burial roster sources", "Оршуулгын жагсаалтын эх сурвалж")}: {srcs.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" style={{ color: "#84321f" }}>[{i + 1}]</a>)}</p>
                    )}
                  </section>
                );
              })()}
            </div>
          </>
        )}

        {selPerson && (
          <>
            <div style={{ background: "linear-gradient(145deg,#2e2218,#5f3928)", color: "#fff8eb", padding: "22px 22px 20px", position: "relative" }}>
              <div style={{ display: "flex", alignItems: "stretch", gap: 16 }}>
                {selPerson.photo ? (
                  <span style={{ flex: "0 0 auto" }}>
                    <Portrait id={selPerson.id} src={selPerson.photo} alt={selPerson.name} controls badge thumb style={{ width: 96, height: 138, borderRadius: 16, objectFit: "cover", background: "#efe1c3", border: "2px solid rgba(255,248,236,.3)", display: "block" }} />
                  </span>
                ) : (
                  <span style={{ fontFamily: "var(--font-display)", display: "flex", alignItems: "center", justifyContent: "center", width: 96, height: 138, flex: "0 0 auto", borderRadius: 16, background: orgTint(selPerson.org), fontSize: 48 }}>{selPerson.glyph}</span>
                )}
                <div style={{ minWidth: 0, paddingTop: 2, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                  <span style={pill("rgba(255,255,255,.14)")}>{selPerson.year}{locale === "ko" ? "년 " : " "}{selPerson.country === "조선" ? T("활동", "active", "идэвхтэй") : T("입국", "arrived", "ирсэн")}</span>
                  <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: selPerson.name.length > 22 ? 17 : selPerson.name.length > 17 ? 20 : selPerson.name.length > 12 ? 23 : 26, margin: "10px 0 0", letterSpacing: "-.03em", lineHeight: 1.12, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{selPerson.name}</h2>
                  {selPerson.en && <p style={{ margin: "3px 0 0", fontSize: 13, fontWeight: 600, color: "rgba(255,248,235,.82)", lineHeight: 1.3 }}>{selPerson.en}</p>}
                  <p style={{ margin: "7px 0 0", fontSize: 12.5, color: "rgba(255,248,235,.72)" }}>
                    {selPerson.life}{ageFromLife(selPerson.life) ? <span style={{ color: "#f0c98a", fontWeight: 700 }}> · {T(`향년 ${ageFromLife(selPerson.life)}세`, `aged ${ageFromLife(selPerson.life)}`, `${ageFromLife(selPerson.life)} насалсан`)}</span> : ""}
                  </p>
                  {/* 신축 스페이서: 버튼을 컬럼 바닥(사진+원본/컬러 높이)에 맞추고, 위로 최소 간격 확보 */}
                  <span aria-hidden style={{ flex: 1, minHeight: 14 }} />
                  <a href={`/people/${selPerson.id}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 12px", borderRadius: 9, border: "1px solid rgba(255,248,236,.4)", background: "rgba(255,248,236,.16)", color: "#fff8ed", fontSize: 11.5, fontWeight: 800, textDecoration: "none", whiteSpace: "nowrap" }}>
                    {T("상세 프로필 바로가기", "Full profile", "Дэлгэрэнгүй намтар")} <span aria-hidden>→</span>
                  </a>
                </div>
              </div>
            </div>

            <div style={{ padding: "16px 20px 24px", overflowY: "auto" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
                <span style={pill("rgba(31,111,139,.12)", "#1f6f8b")}>{selPerson.org}</span>
                <span style={pill("rgba(105,76,43,.1)", "#604a33")}>{selPerson.role}</span>
                <span style={pill("rgba(105,76,43,.1)", "#604a33")}>{selPerson.country}</span>
                <button onClick={() => setSelected({ kind: "place", id: selPerson.place })} style={{ ...pill("rgba(155,61,45,.1)", "#9b3d2d"), border: 0, cursor: "pointer" }}>⚓ {selPerson.placeName}</button>
                {selPerson.burial && (
                  <span style={pill("rgba(74,58,40,.12)", "#4a3a28")}>🪦 {T("안장", "Buried", "Оршуулга")} · {selPerson.burial}</span>
                )}
              </div>

              <section style={{ padding: 15, background: "#fff9ee", border: `1px solid ${C.line}`, borderRadius: 18, marginBottom: 14 }}>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "#594935" }}>{selPerson.summary}</p>
              </section>

              {selPerson.facts.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginBottom: 14 }}>
                  {selPerson.facts.map(([label, value], i) => (
                    <div key={i} style={{ borderRadius: 12, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.5)", padding: "8px 10px" }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: C.faint, textTransform: "uppercase" }}>{label}</div>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: "#3e2c1d", marginTop: 1 }}>{value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* relationships — the interconnection words */}
              {relations.length > 0 && (
                <section style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 10px", color: "#3e2c1d" }}>{T("연관 관계", "Relationships", "Холбоо харилцаа")}</h3>
                  <ul style={{ display: "grid", gap: 8, margin: 0, padding: 0, listStyle: "none" }}>
                    {relations.map((r, i) => (
                      <li key={i}>
                        <button onClick={() => setSelected({ kind: "person", id: r.other.id })} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "10px 12px", borderRadius: 14, background: "#fff9ee", border: `1px solid ${C.line}`, cursor: "pointer", textAlign: "left" }}>
                          <span style={pill(r.color)}>{r.label}</span>
                          <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 800, color: "#3e2c1d" }}>
                            {r.outgoing ? <ArrowRight size={13} /> : <ArrowRight size={13} style={{ transform: "rotate(180deg)" }} />}
                            {r.other.name}
                          </span>
                        </button>
                        <p style={{ margin: "4px 0 0", paddingLeft: 4, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>{r.note}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {selPerson.timeline.length > 0 && (
                <section style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 10px", color: "#3e2c1d" }}>{T("연표", "Timeline", "Он дараалал")}</h3>
                  <div style={{ position: "relative", paddingLeft: 14 }}>
                    <div style={{ position: "absolute", left: 4, top: 4, bottom: 4, width: 2, background: "rgba(155,61,45,.25)" }} />
                    {selPerson.timeline.map(([yr, text], i) => (
                      <div key={i} style={{ position: "relative", padding: "5px 0 9px 12px" }}>
                        <span style={{ position: "absolute", left: -12, top: 8, width: 8, height: 8, borderRadius: 99, background: "#9b3d2d", boxShadow: "0 0 0 3px rgba(255,251,242,.85)" }} />
                        <span style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 12.5, color: "#9b3d2d" }}>{yr}</span>
                        <p style={{ margin: "1px 0 0", fontSize: 12.5, color: "#594935", lineHeight: 1.5 }}>{text}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {selPerson.interview && (
                <section style={{ borderLeft: "3px solid #bf6b22", background: "rgba(191,107,34,.08)", padding: "12px 13px", borderRadius: 12, marginBottom: 14 }}>
                  <span style={{ fontSize: 11, fontWeight: 900, color: "#a0641f", letterSpacing: ".04em" }}>{T("인터뷰", "Interview", "Ярилцлага")}</span>
                  <p style={{ margin: "5px 0 0", fontSize: 13.5, color: "#664221", lineHeight: 1.6, fontWeight: 600 }}>“{selPerson.interview}”</p>
                </section>
              )}

              {(selPerson.video || selPerson.photos.length > 0) && (
                <section style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 8px", color: "#3e2c1d" }}>{T("자료", "Materials", "Материал")}</h3>
                  <div style={{ display: "grid", gap: 6, fontSize: 12.5 }}>
                    {selPerson.video && (
                      <div style={{ borderRadius: 12, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.5)", padding: "9px 11px" }}>
                        <span style={{ fontWeight: 800, color: "#684a80" }}>{T("영상", "Video", "Бичлэг")} </span><span style={{ color: "#594935" }}>{selPerson.video}</span>
                      </div>
                    )}
                    {selPerson.photos.map((ph, i) => (
                      <div key={i} style={{ borderRadius: 12, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.5)", padding: "9px 11px" }}>
                        <span style={{ fontWeight: 800, color: "#1f6f8b" }}>{T("사진", "Photo", "Зураг")} </span><span style={{ color: "#594935" }}>{ph}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section style={{ marginBottom: 14 }}>
                <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 8px", color: "#3e2c1d" }}>{T("참고 출처", "References", "Эх сурвалж")}</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: selPerson.sources.length > 0 ? 8 : 0 }}>
                  {/* 검증된 링크만 표기 (잘못 매칭되는 자동 링크는 데이터에서 빈값 처리) */}
                  {selPerson.wiki && (
                    <a href={selPerson.wiki} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 11px", borderRadius: 99, border: `1px solid ${C.line}`, background: "#fff8ec", color: "#84321f", fontSize: 12, fontWeight: 800, textDecoration: "none" }}>{T("위키백과", "Wikipedia (KO)", "Wikipedia (KO)")} ↗</a>
                  )}
                  {selPerson.wikiEn && (
                    <a href={selPerson.wikiEn} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 11px", borderRadius: 99, border: `1px solid ${C.line}`, background: "#fff8ec", color: "#5f4d39", fontSize: 12, fontWeight: 800, textDecoration: "none" }}>Wikipedia ↗</a>
                  )}
                  {selPerson.namu && (
                    <a href={selPerson.namu} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 11px", borderRadius: 99, border: `1px solid ${C.line}`, background: "#fff8ec", color: "#3a7d44", fontSize: 12, fontWeight: 800, textDecoration: "none" }}>{T("나무위키", "Namuwiki", "Namuwiki")} ↗</a>
                  )}
                  {!selPerson.wiki && !selPerson.wikiEn && !selPerson.namu && (
                    <span style={{ fontSize: 11.5, color: C.muted }}>{T("검증된 외부 링크 없음", "No verified external links", "Баталгаажсан холбоос алга")}</span>
                  )}
                </div>
                {selPerson.sources.length > 0 && (
                  <ul style={{ display: "grid", gap: 6, margin: 0, padding: 0, listStyle: "none" }}>
                    {selPerson.sources.map((s, i) => (
                      <li key={i} style={{ borderRadius: 12, border: `1px solid ${C.line}`, background: "rgba(255,255,255,.5)", padding: "8px 11px" }}>
                        <span style={{ fontSize: 12.5, fontWeight: 800, color: "#3e2c1d" }}>{s.t}</span>
                        <span style={{ display: "block", fontSize: 11.5, color: C.muted }}>{s.a}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {selPerson.photo && (
                <p style={{ margin: "10px 0 0", fontSize: 10.5, color: C.faint }}>{T("사진 출처", "Photo", "Зураг")}: {selPerson.photoSource} (CC/PD)</p>
              )}
            </div>
          </>
        )}

        {selHeritage && (
          <>
            <div style={{ background: `linear-gradient(145deg,#2e2218,${heritageStyle(selHeritage.type).color})`, color: "#fff8eb", padding: "22px 22px 20px" }}>
              <span style={pill("rgba(255,255,255,.16)")}>{heritageStyle(selHeritage.type).glyph} {T("선교 유적지", "Heritage", "Дурсгал")} · {tl(locale, "htype", selHeritage.type, selHeritage.type)}</span>
              <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 24, margin: "12px 0 4px", letterSpacing: "-.03em" }}>{hL(selHeritage).name}</h2>
              <p style={{ margin: 0, fontSize: 13, color: "rgba(255,248,235,.85)" }}>{hL(selHeritage).city} · {hL(selHeritage).region}{selHeritage.year ? ` · ${selHeritage.year}${locale === "ko" ? "년" : ""}` : ""}{selHeritage.coordUncertain ? ` · ${T("좌표 근사치", "approx. location", "ойролцоо байршил")}` : ""}</p>
            </div>
            <div style={{ padding: "18px 20px 24px", overflowY: "auto" }}>
              {selHeritage.photo && (
                <figure style={{ margin: "0 0 14px" }}>
                  <img loading="lazy" onError={(e) => { const f = e.currentTarget.parentElement; if (f) f.style.display = "none"; }} src={selHeritage.photo} alt={selHeritage.name} style={{ width: "100%", height: 170, objectFit: "cover", borderRadius: 14, background: "#efe1c3", display: "block" }} />
                  {selHeritage.photoSource && <figcaption style={{ margin: "5px 2px 0", fontSize: 10.5, lineHeight: 1.4, color: C.faint }}>{selHeritage.photoSource}</figcaption>}
                </figure>
              )}
              <section style={{ padding: 15, background: "#fff9ee", border: `1px solid ${C.line}`, borderRadius: 18, marginBottom: 14 }}>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.75, color: "#594935" }}>{hL(selHeritage).summary}</p>
              </section>
              {selHeritage.unesco && (
                <section style={{ marginBottom: 14, padding: "11px 13px", borderRadius: 14, background: "rgba(191,107,34,.1)", border: "1px solid rgba(191,107,34,.3)" }}>
                  <div style={{ fontSize: 11, fontWeight: 900, color: "#a0641f", marginBottom: 3 }}>🏛 {T("유네스코 등재 추진", "UNESCO bid in progress", "ЮНЕСКО-д санал болгож буй")}</div>
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: "#6b4a1f" }}>{hL(selHeritage).unesco}</p>
                </section>
              )}
              {selHeritage.people.length > 0 && (
                <section style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 8px", color: "#3e2c1d" }}>관련 인물</h3>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {selHeritage.people.map((nm) => {
                      const pp = data.people.find((p) => nm.includes(p.name) || p.name.includes(nm.replace(/\(.*\)/, "").trim()));
                      return pp
                        ? <button key={nm} onClick={() => setSelected({ kind: "person", id: pp.id })} style={{ ...pill("rgba(135,93,167,.12)", "#5a3f72"), border: `1px solid ${C.line}`, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>{pp.photo ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(pp.photo)} alt="" style={{ width: 18, height: 18, borderRadius: 99, objectFit: "cover" }} /> : <span>{pp.glyph}</span>} {nm}</button>
                        : <span key={nm} style={{ ...pill("rgba(120,100,80,.1)", "#6b5e4b"), border: `1px solid ${C.line}` }}>{nm}</span>;
                    })}
                  </div>
                </section>
              )}
              {(() => {
                // C3: 같은 좌표 기준 인근 거점(지도 장소)·유적을 거리순으로 연결. 좌표 근사치는 제외.
                const nearPlaces = data.places
                  .map((p) => ({ p, d: distKm(selHeritage.lat, selHeritage.lng, p.lat, p.lng) }))
                  .filter((x) => x.d <= 12).sort((a, b) => a.d - b.d).slice(0, 4);
                const nearHeritage = HERITAGE
                  .filter((h) => h.id !== selHeritage.id && !h.coordUncertain)
                  .map((h) => ({ h, d: distKm(selHeritage.lat, selHeritage.lng, h.lat, h.lng) }))
                  .filter((x) => x.d <= 6).sort((a, b) => a.d - b.d).slice(0, 4);
                if (!nearPlaces.length && !nearHeritage.length) return null;
                const km = (d: number) => (d < 1 ? `${Math.round(d * 1000)}m` : `${d.toFixed(1)}km`);
                return (
                  <section style={{ marginBottom: 14 }}>
                    <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 8px", color: "#3e2c1d" }}>{T("인근 거점·유적", "Nearby places", "Ойролцоох газрууд")}</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {nearPlaces.map(({ p, d }) => (
                        <button key={`pl-${p.id}`} onClick={() => setSelected({ kind: "place", id: p.id })} style={{ ...pill("rgba(155,61,45,.1)", "#84321f"), border: `1px solid ${C.line}`, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}>
                          {p.glyph} {p.name} <span style={{ color: C.faint, fontWeight: 700 }}>{km(d)}</span>
                        </button>
                      ))}
                      {nearHeritage.map(({ h, d }) => (
                        <button key={`h-${h.id}`} onClick={() => { setShowHeritage(true); setSelected({ kind: "heritage", id: h.id }); }} style={{ ...pill("rgba(122,74,158,.1)", "#5a3f72"), border: `1px solid ${C.line}`, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}>
                          {heritageStyle(h.type).glyph} {hL(h).name} <span style={{ color: C.faint, fontWeight: 700 }}>{km(d)}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })()}
              {selHeritage.source.length > 0 && (
                <section>
                  <h3 style={{ fontSize: 13.5, fontWeight: 900, margin: "0 0 8px", color: "#3e2c1d" }}>{T("참고 출처", "References", "Эх сурвалж")}</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {selHeritage.source.map((u, i) => (
                      <a key={i} href={u} target="_blank" rel="noreferrer" style={{ fontSize: 12, fontWeight: 700, color: "#84321f", textDecoration: "none", border: `1px solid ${C.line}`, borderRadius: 10, padding: "7px 10px", background: "rgba(255,255,255,.5)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.replace(/^https?:\/\//, "").slice(0, 46)} ↗</a>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </>
        )}

        {selBuried && (
          <>
            <div style={{ background: "linear-gradient(145deg,#2e2218,#4a3a28)", color: "#fff8eb", padding: "22px 22px 20px", position: "relative" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 15 }}>
                {selBuried.photo
                  ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(selBuried.photo)} alt={selBuried.nameKo || selBuried.nameEn} style={{ width: 88, height: 112, flex: "0 0 auto", borderRadius: 16, objectFit: "cover", background: "#efe1c3", border: "2px solid rgba(255,248,236,.3)" }} />
                  : <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 88, height: 112, flex: "0 0 auto", borderRadius: 16, background: "rgba(255,248,236,.14)", fontSize: 40 }}>✝</span>}
                <div style={{ minWidth: 0 }}>
                  <span style={pill("rgba(255,255,255,.16)")}>✝ {T("안장 선교사", "Buried missionary", "Оршуулсан номлогч")}{selBuried.uncertain ? ` · ${T("확인 필요", "needs check", "шалгах")}` : ""}</span>
                  <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 23, margin: "10px 0 2px", letterSpacing: "-.03em" }}>{locale === "ko" ? (selBuried.nameKo || selBuried.nameEn) : (selBuried.nameEn || selBuried.nameKo)}</h2>
                  {selBuried.nameKo && selBuried.nameEn && <p style={{ margin: 0, fontSize: 12.5, color: "rgba(255,248,235,.8)" }}>{locale === "ko" ? selBuried.nameEn : selBuried.nameKo}</p>}
                  {selBuried.life && <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "rgba(255,248,235,.8)" }}>{selBuried.life}{ageFromLife(selBuried.life) ? ` · ${T(`향년 ${ageFromLife(selBuried.life)}세`, `aged ${ageFromLife(selBuried.life)}`, `${ageFromLife(selBuried.life)} насалсан`)}` : ""}</p>}
                </div>
              </div>
            </div>
            <div style={{ padding: "18px 20px 24px", overflowY: "auto" }}>
              {selBuried.role && (
                <section style={{ padding: 15, background: "#fff9ee", border: `1px solid ${C.line}`, borderRadius: 18, marginBottom: 12 }}>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "#594935" }}>{selBuried.role}</p>
                </section>
              )}
              <button onClick={() => setSelected({ kind: "place", id: selBuried.cemId })} style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", border: `1px solid ${C.line}`, borderRadius: 12, padding: "10px 12px", background: "rgba(255,255,255,.5)", cursor: "pointer", color: "#3e2c1d", fontSize: 12.5, fontWeight: 800, marginBottom: 12 }}>♰ {selBuried.cemName} <span style={{ marginLeft: "auto", color: "#9b3d2d" }}>{T("묘역 보기 →", "View cemetery →", "Оршуулга үзэх →")}</span></button>
              {selBuried.note && <p style={{ margin: "0 0 12px", fontSize: 11.5, color: C.muted, lineHeight: 1.6 }}>※ {selBuried.note}</p>}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {selBuried.wiki && <a href={selBuried.wiki} target="_blank" rel="noreferrer" style={{ display: "inline-flex", padding: "6px 11px", borderRadius: 99, border: `1px solid ${C.line}`, background: "#fff8ec", color: "#84321f", fontSize: 12, fontWeight: 800, textDecoration: "none" }}>{T("위키백과", "Wikipedia (KO)", "Wikipedia (KO)")} ↗</a>}
                {selBuried.nameEn && <a href={`https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(selBuried.nameEn)}`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", padding: "6px 11px", borderRadius: 99, border: `1px solid ${C.line}`, background: "#fff8ec", color: "#5f4d39", fontSize: 12, fontWeight: 800, textDecoration: "none" }}>Wikipedia ↗</a>}
              </div>
              {selBuried.srcs.length > 0 && (
                <p style={{ margin: "6px 0 0", fontSize: 10.5, color: C.faint, lineHeight: 1.5 }}>{T("묘역 명단 출처", "Roster sources", "Жагсаалтын эх сурвалж")}: {selBuried.srcs.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" style={{ color: "#84321f" }}>[{i + 1}]</a>)}{selBuried.photo && ` · ${T("사진", "Photo", "Зураг")}: Wikimedia(CC/PD)`}</p>
              )}
            </div>
          </>
        )}

        {!selPerson && !selPlace && !selEvent && !selHeritage && !selBuried && filterActive && (
          <div style={{ padding: "20px 18px 24px", overflowY: "auto", height: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={pill("rgba(155,61,45,.9)")}>{T(`필터 결과 · ${visiblePeople.length}명`, `Results · ${visiblePeople.length}`, `Үр дүн · ${visiblePeople.length}`)}</span>
              <button onClick={clearFilters} style={{ border: 0, background: "transparent", color: "#9b3d2d", cursor: "pointer", fontSize: 11.5, fontWeight: 800 }}>{T("필터 해제", "Clear filters", "Шүүлт цэвэрлэх")}</button>
            </div>
            <p style={{ margin: "8px 0 12px", fontSize: 11.5, color: C.muted, lineHeight: 1.5 }}>{T("선택한 조건에 해당하는 선교사입니다. 카드를 누르면 상세로 가고, 뒤로가기로 이 목록으로 돌아옵니다.", "Missionaries matching your filters. Click a card for details; use back to return to this list.", "Таны шүүлтэд тохирох номлогчид. Карт дарж дэлгэрэнгүй үзэж, буцах товчоор энэ жагсаалтад эргэн ирнэ.")}</p>
            <div style={{ display: "grid", gap: 7 }}>
              {visiblePeople.map((p) => {
                const span = p.active.map(([s, e]) => `${s}–${e}`).join(", ");
                return (
                  <button key={p.id} onClick={() => setSelected({ kind: "person", id: p.id })} style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${C.line}`, borderRadius: 13, padding: "9px 11px", background: "rgba(255,255,255,.6)", color: "#3f3022", cursor: "pointer", textAlign: "left" }}>
                    {p.photo
                      ? <img loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} src={cphoto(p.photo)} alt="" style={{ width: 42, height: 42, flex: "0 0 auto", borderRadius: 10, objectFit: "cover", background: "#efe1c3" }} />
                      : <span style={{ width: 42, height: 42, flex: "0 0 auto", borderRadius: 10, background: orgTint(p.org), display: "flex", alignItems: "center", justifyContent: "center", color: "#fff8ec", fontSize: 18 }}>{p.glyph}</span>}
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}{p.en ? <span style={{ fontWeight: 600, fontSize: 11, color: C.muted }}> · {p.en}</span> : null}</span>
                      <span style={{ display: "block", marginTop: 1, fontSize: 11.5, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[p.role, p.org].filter(Boolean).join(" · ")}</span>
                      <span style={{ display: "block", marginTop: 2, fontSize: 11.5, fontWeight: 800, color: "#a0641f" }}>🕰 {T("활동", "Active", "Идэвхтэй")} {span || "—"}{p.life ? `  · ${T("생애", "Life", "Амьдрал")} ${p.life}` : ""}</span>
                    </span>
                    <ArrowRight size={15} style={{ flex: "0 0 auto", color: C.faint }} />
                  </button>
                );
              })}
              {!visiblePeople.length && <p style={{ fontSize: 12.5, color: C.muted }}>{T("조건에 맞는 인물이 없습니다. 필터를 줄여 보세요.", "No one matches. Try fewer filters.", "Тохирох хүн алга. Шүүлтээ багасгана уу.")}</p>}
            </div>
          </div>
        )}

        {!selPerson && !selPlace && !selEvent && !selHeritage && !selBuried && !filterActive && (
          <div style={{ padding: "24px 22px 28px", overflowY: "auto", height: "100%" }}>
            <span style={pill("rgba(191,107,34,.9)")}>{T("한국 선교의 시초", "The first missionaries in Korea", "Солонгос дахь анхны номлогчид")}</span>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: 23, margin: "12px 0 8px", letterSpacing: "-.03em", color: "#3e2c1d" }}>{T("복음의 첫 길을 연 사람들", "Those who opened the first road", "Анхны замыг нээсэн хүмүүс")}</h2>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.75, color: "#5f4d39" }}>
              {T(
                "조선의 문이 아직 닫혀 있던 때, 만주·일본에서 옮겨진 성경이 먼저 닿았고, 1884–85년 제물포를 통해 알렌·언더우드·아펜젤러·스크랜튼이 들어와 의료와 교육으로 첫 길을 냈습니다. 이 시초의 사람들부터 만나 보세요.",
                "While Korea's door was still closed, the Bible translated in Manchuria and Japan arrived first; in 1884–85 Allen, Underwood, Appenzeller, and Scranton came through Jemulpo and opened the first road through medicine and education. Begin with these first missionaries.",
                "Солонгосын хаалга хаалттай байх үед Манжуур, Японд орчуулагдсан Библи түрүүлж ирж, 1884–85 онд Аллен, Андервүд, Аппензеллер, Скрантон нар Жемүлпогоор ирж, анагаах, боловсролоор анхны замыг нээсэн. Эдгээр анхны номлогчдоос эхэлнэ үү.",
              )}
            </p>

            <h3 style={{ ...hdr, margin: "20px 0 8px" }}>{T("시초가 된 사람들", "The founders", "Анхдагчид")}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {PIONEER_IDS.map((id) => {
                const p = data.people.find((x) => x.id === id);
                if (!p) return null;
                return (
                  <button key={id} onClick={() => setSelected({ kind: "person", id })} style={{ display: "flex", alignItems: "center", gap: 9, border: `1px solid ${C.line}`, borderRadius: 11, padding: "7px 11px", background: "rgba(255,255,255,.6)", cursor: "pointer", color: "#3e2c1d", fontSize: 12.5, fontWeight: 800, textAlign: "left" }}>
                    <span style={{ fontFamily: "var(--font-display)", fontSize: 15, flex: "0 0 auto", width: 20, textAlign: "center" }}>{p.glyph}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                    <span style={{ color: C.muted, fontWeight: 700, flex: "0 0 auto" }}>{p.year}</span>
                    <ArrowRight size={14} style={{ flex: "0 0 auto", color: C.faint }} />
                  </button>
                );
              })}
            </div>

            <h3 style={{ ...hdr, margin: "20px 0 8px" }}>{T("입국·거점 항구", "Ports of Entry", "Орох боомтууд")}</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {data.places.filter((p) => p.cat === "port").map((p) => (
                <button key={p.id} onClick={() => setSelected({ kind: "place", id: p.id })} style={{ ...pill("#0d3b66"), border: 0, cursor: "pointer" }}>⚓ {p.name}</button>
              ))}
            </div>

            {cemeteries.length > 0 && (<>
              <h3 style={{ ...hdr, margin: "20px 0 8px" }}>{T("선교 묘역", "Cemeteries", "Оршуулгын газар")}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {cemeteries.map((c) => (
                  <button key={c.id} onClick={() => setSelected({ kind: "place", id: c.id })} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: `1px solid ${C.line}`, borderRadius: 11, padding: "9px 12px", background: "rgba(255,255,255,.55)", cursor: "pointer", color: "#3e2c1d", fontSize: 12.5, fontWeight: 800 }}>
                    <span>♰ {c.name}</span><span style={{ color: C.muted, fontWeight: 600 }}>{buriedAt(c.name).length + (BURIED_EXTRA[c.id]?.length ?? 0)}{T("명", "", "")}</span>
                  </button>
                ))}
              </div>
            </>)}

            <h3 style={{ ...hdr, margin: "20px 0 8px" }}>{T("시대의 흐름", "Flow of Eras", "Үеүүдийн урсгал")}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {ERAS.map((e) => (
                <button key={e.key} onClick={() => setYearSnapshot(Math.round((e.from + e.to) / 2))} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: `1px solid ${C.line}`, borderRadius: 11, padding: "9px 12px", background: "rgba(255,255,255,.55)", cursor: "pointer", color: "#3e2c1d", fontSize: 12.5, fontWeight: 800 }}>
                  <span>{tl(locale, "era", e.key, e.label)}</span><span style={{ color: "#9b3d2d" }}>→</span>
                </button>
              ))}
            </div>

            <h3 style={{ ...hdr, margin: "20px 0 8px" }}>{T(`선교 유적지 ${HERITAGE.length}곳`, `Heritage Sites · ${HERITAGE.length}`, `Дурсгалт газар · ${HERITAGE.length}`)}</h3>
            <p style={{ margin: "0 0 8px", fontSize: 11.5, color: C.muted, lineHeight: 1.6 }}>{T(
              "교회·학교·병원·선교부 등 전국 선교 유적을 지도 위에 모았습니다. 광주 양림동·대구 청라언덕·전주·순천 매산등 등은 유네스코 세계유산 등재가 추진되고 있습니다.",
              "Mission heritage across the country — churches, schools, hospitals, stations — gathered on the map. Gwangju Yangnim-dong, Daegu Cheongna Hill, Jeonju, and Suncheon Maesan are being proposed for UNESCO World Heritage listing.",
              "Сүм, сургууль, эмнэлэг, төв зэрэг улс даяарх номлолын дурсгалыг газрын зураг дээр цуглуулсан. Кванжу Янримдон, Тэгу Чонра толгод, Жонжу, Сунчон Мэсан зэрэг нь ЮНЕСКО-гийн өвд бүртгүүлэхээр санал болгож байна.",
            )}</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {["gwangju_wilson_house", "daegu_cheongna_houses", "jeonju_seomun_church", "suncheon_coit_house", "jeongdong_first_church"].map((id) => {
                const h = HERITAGE.find((x) => x.id === id);
                return h ? <button key={id} onClick={() => setSelected({ kind: "heritage", id })} style={{ ...pill(heritageStyle(h.type).color), border: 0, cursor: "pointer" }}>{heritageStyle(h.type).glyph} {hL(h).city}</button> : null;
              })}
            </div>
            <p style={{ margin: "8px 0 0", fontSize: 10.5, color: C.faint, lineHeight: 1.5 }}>{T(
              "유네스코 추진: (사)한국선교유적연구회(서만철)와 8개 지자체 ‘선교기지 세계유산 등재 지방정부협의회’(2025~). ※ 아직 등재·잠정목록 등재가 아닌 추진 단계입니다.",
              "UNESCO bid: the Korea Mission Heritage Research Society and a council of 8 local governments (2025–). Note: this is still a proposal stage, not yet listed or on the tentative list.",
              "ЮНЕСКО-гийн санал: Солонгосын номлолын өвийн судалгааны нийгэмлэг ба 8 орон нутгийн зөвлөл (2025–). Тэмдэглэл: одоогоор бүртгэгдээгүй, зөвхөн санал болгох шатанд.",
            )}</p>

            <p style={{ margin: "20px 0 0", fontSize: 11.5, color: C.muted, lineHeight: 1.6 }}>{T(
              "위 검색창·「필터」로 인물을 찾거나, 지도에서 거점을 눌러 흐름을 따라가세요. 상단 메뉴에서 선교 유적지·인물을 바로 고를 수도 있습니다.",
              "Search or use 'Filter' above to find people, or click a station on the map to follow the flow. You can also pick heritage sites and people from the top menu.",
              "Дээрх хайлт·'Шүүлт'-ээр хүн хайх, эсвэл газрын зураг дээр төв дарж урсгалыг дагана уу. Дээд цэснээс дурсгалт газар·хүмүүсийг шууд сонгож болно.",
            )}</p>
          </div>
        )}
      </article>
      </div>
    </div>
  );
}
