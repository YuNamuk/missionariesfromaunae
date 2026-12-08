"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { COLORIZED, colorSrc, bwSrc } from "@/lib/data/colorized";
import { useLocale } from "@/components/locale-mode";
import { thumb as toThumb } from "@/lib/thumbs";

const triT = (locale: string, ko: string, en: string, mn: string) => (locale === "mn" ? mn : locale === "en" ? en : ko);

// 사이트 전역 '컬러 복원본 보기' 선호 — localStorage에 저장하고, 한 번 켜면
// 지도·흐름·상세 등 모든 초상이 함께 컬러로 바뀐다(설정·카드 어디서 켜든 동기화).
const KEY = "portrait-color";
type Ctx = { color: boolean; setColor: (v: boolean) => void; toggle: () => void };
const ColorCtx = createContext<Ctx>({ color: false, setColor: () => {}, toggle: () => {} });

export function ColorModeProvider({ children }: { children: React.ReactNode }) {
  const [color, setColorState] = useState(false);
  useEffect(() => {
    try { setColorState(window.localStorage.getItem(KEY) === "1"); } catch {}
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setColorState(e.newValue === "1"); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const persist = (v: boolean) => { try { window.localStorage.setItem(KEY, v ? "1" : "0"); } catch {} };
  const setColor = useCallback((v: boolean) => { setColorState(v); persist(v); }, []);
  const toggle = useCallback(() => setColorState((p) => { persist(!p); return !p; }), []);
  return <ColorCtx.Provider value={{ color, setColor, toggle }}>{children}</ColorCtx.Provider>;
}

export const useColorMode = () => useContext(ColorCtx);

/** 컬러본이 존재하는 인물(id 또는 원본 경로 기준)인지. */
export function hasColorFor(idOrSrc?: string | null): boolean {
  if (!idOrSrc) return false;
  if (COLORIZED.has(idOrSrc)) return true;
  return !!colorSrc(idOrSrc);
}

/** 전역 컬러 모드에 반응하는 초상 이미지. 컬러본이 있으면 원본↔컬러 전환.
 *  사진별 개별 선택(override)이 가능 — 전역 토글은 '아직 손대지 않은' 사진의 기본값.
 *  controls=true면 사진 바로 아래에 [원본 | 컬러] 분절 선택을, badge=true면 컬러일 때 'AI 복원' 표기.
 *  thumb=true면 빌드 때 만든 WebP 썸네일(lib/thumbs.ts)을 쓴다 — 작게 보이는 카드·아바타용. */
export function Portrait({
  id, src, alt, className, style, controls = false, badge = false, block = false, thumb = false,
}: {
  id?: string; src: string; alt: string; className?: string; style?: React.CSSProperties;
  controls?: boolean; badge?: boolean; block?: boolean; thumb?: boolean;
}) {
  const { color } = useColorMode();
  const { locale } = useLocale();
  const [override, setOverride] = useState<boolean | null>(null);
  const cSrc = colorSrc(src) ?? (id && COLORIZED.has(id) ? `/portraits/${id}-color.jpg` : null);
  // 원본(흑백) 보기: 합성·테두리 원본이면 정돈된 흑백본(-bw)을 대신 표시.
  const origSrc = bwSrc(src) ?? src;
  const effective = override ?? color;
  const showColor = effective && !!cSrc;
  return (
    // inline-block + 블록 스택: 분절 컨트롤이 이미지보다 넓어도 이미지가 늘어나지(비율 깨지지) 않게.
    // block=true면 부모 폭을 채워(격자 셀 등) 이미지가 셀 가로를 꽉 채운다.
    <span style={block ? { display: "block", lineHeight: 0 } : { display: "inline-block", flex: "none", lineHeight: 0, verticalAlign: "top" }}>
      <span style={{ position: "relative", display: "block", lineHeight: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={(thumb ? toThumb : (s: string) => s)(showColor ? (cSrc as string) : origSrc)} alt={alt} className={className} style={style} loading={thumb ? "lazy" : undefined} decoding="async" />
        {badge && showColor && (
          <span style={{ position: "absolute", left: 4, top: 4, padding: "1px 6px", borderRadius: 99, background: "rgba(40,26,14,.78)", color: "#ffe7c2", fontSize: 8.5, fontWeight: 800, letterSpacing: ".02em", pointerEvents: "none" }}>{triT(locale, "AI 복원", "AI restored", "AI сэргээсэн")}</span>
        )}
      </span>
      {controls && cSrc && (
        <span style={{ display: "flex", marginTop: 4, borderRadius: 8, overflow: "hidden", border: "1px solid rgba(77,56,34,.22)", lineHeight: 1 }}>
          {([["원본", false, triT(locale, "원본", "Original", "Эх хувь")], ["컬러", true, triT(locale, "컬러", "Color", "Өнгөт")]] as const).map(([key, val, lbl]) => {
            const on = effective === val;
            return (
              <button key={key} type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOverride(val); }}
                style={{ flex: 1, padding: "3px 0", border: "none", cursor: "pointer", fontSize: 10, fontWeight: 800, background: on ? "#9b3d2d" : "rgba(255,255,255,.72)", color: on ? "#fff8ec" : "#6b5e4b" }}>
                {lbl}
              </button>
            );
          })}
        </span>
      )}
    </span>
  );
}

/** 설정 등에서 쓰는 전역 컬러 토글 버튼(가로 폭 100%). */
export function ColorToggle({ style }: { style?: React.CSSProperties }) {
  const { color, toggle } = useColorMode();
  const { locale } = useLocale();
  return (
    <button onClick={toggle} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", border: "1px solid rgba(77,56,34,.18)", borderRadius: 10, padding: "9px 11px", background: color ? "#9b3d2d" : "rgba(255,255,255,.6)", color: color ? "#fff8ed" : "#5f4d39", fontSize: 12.5, fontWeight: 800, cursor: "pointer", ...style }}>
      <span>🎨 {triT(locale, "초상 컬러 복원", "Colorize portraits", "Хөрөг өнгөтгөх")}</span><span>{color ? triT(locale, "● 켜짐", "● On", "● Асаалттай") : triT(locale, "○ 꺼짐", "○ Off", "○ Унтраалттай")}</span>
    </button>
  );
}
