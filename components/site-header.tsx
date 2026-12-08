"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { PEOPLE, PLACES, BURIAL } from "@/lib/data";
import { ERAS, DENOM_LIST, ROLE_LIST, REGIONS, denomOf, regionOf, roleTagsOf } from "@/lib/data/meta";
import { HERITAGE } from "@/lib/data/heritage";
import { MapSettingsButton } from "@/components/map-settings";
import { LocaleToggle, useLocale } from "@/components/locale-mode";
import { usePopupKeys } from "@/components/use-popup-keys";
import { t } from "@/lib/i18n/ui";
import { tl } from "@/lib/i18n/labels";
import { localName } from "@/lib/data/i18n-names";
import type { Locale } from "@/lib/i18n/locale";

// ── 정적 디렉터리 데이터(카테고리별 인물). 헤더는 '필터'가 아니라 '표기·탐색'. ──
const SORTED = [...PEOPLE].sort((a, b) => a.year - b.year);
type Group = { key: string; label: string; people: { id: string; name: string; year: number }[] };
const slim = (p: (typeof PEOPLE)[number]) => ({ id: p.id, name: p.name, year: p.year });
function build(list: { key: string; label: string }[], keyOf: (p: (typeof PEOPLE)[number]) => string | string[]): Group[] {
  return list
    .map(({ key, label }) => ({ key, label, people: SORTED.filter((p) => { const k = keyOf(p); return Array.isArray(k) ? k.includes(key) : k === key; }).map(slim) }))
    .filter((g) => g.people.length > 0);
}
const DENOM_GROUPS = build(DENOM_LIST, (p) => denomOf(p.org));
const ROLE_GROUPS = build(ROLE_LIST, (p) => roleTagsOf(p.role));
const REGION_GROUPS = build(REGIONS, (p) => regionOf(p.place));
const COUNTRY_GROUPS: Group[] = [...new Set(PEOPLE.map((p) => p.country).filter(Boolean))]
  .map((c) => ({ key: c, label: c, people: SORTED.filter((p) => p.country === c).map(slim) }));
const CEMETERIES = [...new Set(Object.values(BURIAL))]
  .map((id) => PLACES.find((p) => p.id === id))
  .filter((p): p is NonNullable<typeof p> => !!p);
// 선교 유적지: 권역별 디렉터리
const HERITAGE_REGION_ORDER = ["서울·경기", "인천·강화", "충청", "호남", "영남", "관북·서북(북한)", "제주"];
const HERITAGE_GROUPS: Group[] = HERITAGE_REGION_ORDER
  .map((r) => ({ key: r, label: r, people: HERITAGE.filter((h) => h.region === r).map((h) => ({ id: h.id, name: h.name, year: h.year ?? 0 })) }))
  .filter((g) => g.people.length > 0);

const PANEL = "rgba(255,250,237,.99)";
const LINE = "rgba(77,56,34,.18)";

/** 카테고리별 인물 디렉터리 드롭다운 — 클릭하면 그 인물로 지도 이동(필터 아님). */
function DirectoryDrop({ id, label, groups, open, setOpen, onPickPerson }: {
  id: string; label: string; groups: Group[]; open: string | null; setOpen: (v: string | null) => void; onPickPerson: (pid: string) => void;
}) {
  const isOpen = open === id;
  return (
    <div className="relative" onMouseEnter={() => setOpen(id)} onMouseLeave={() => setOpen(isOpen ? null : open)}>
      <button onClick={() => setOpen(isOpen ? null : id)}
        className={clsx("flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors", isOpen ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white")}>
        {label}<span className="text-[8px] opacity-70">▾</span>
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full z-50 w-64 pt-2">
          <div className="max-h-[68vh] overflow-y-auto rounded-xl border p-1.5 shadow-xl" style={{ background: PANEL, borderColor: LINE }}>
            {groups.map((g) => (
              <div key={g.key} className="mb-1.5">
                <div className="px-2 pb-0.5 pt-1 text-[10.5px] font-extrabold uppercase tracking-wider" style={{ color: "#80603b" }}>
                  {g.label} <span className="opacity-60">{g.people.length}</span>
                </div>
                {g.people.map((p) => (
                  <button key={p.id} onClick={() => onPickPerson(p.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] font-semibold transition-colors hover:bg-[#f2e3c8]"
                    style={{ color: "#3e2c1d" }}>
                    <span className="truncate">{p.name}</span>
                    {p.year > 0 && <span className="text-[10.5px] opacity-50">{p.year}</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 단순 내비게이션 드롭다운(시기·묘역) — 항목 클릭 시 지도 이동. */
function NavDrop({ id, label, items, open, setOpen, onPick }: {
  id: string; label: string; items: { key: string; label: string; sub?: string }[]; open: string | null; setOpen: (v: string | null) => void; onPick: (key: string) => void;
}) {
  const isOpen = open === id;
  return (
    <div className="relative" onMouseEnter={() => setOpen(id)} onMouseLeave={() => setOpen(isOpen ? null : open)}>
      <button onClick={() => setOpen(isOpen ? null : id)}
        className={clsx("flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors", isOpen ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white")}>
        {label}<span className="text-[8px] opacity-70">▾</span>
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full z-50 w-60 pt-2">
          <div className="max-h-[60vh] overflow-y-auto rounded-xl border p-1.5 shadow-xl" style={{ background: PANEL, borderColor: LINE }}>
            {items.map((it) => (
              <button key={it.key} onClick={() => onPick(it.key)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[12.5px] font-semibold transition-colors hover:bg-[#f2e3c8]" style={{ color: "#3e2c1d" }}>
                <span>{it.label}</span>{it.sub && <span className="text-[10.5px] opacity-55">{it.sub}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 통합 '둘러보기' — 시대·묘역·유적지·교단·나라·사역·지역을 한 패널에 카드로. */
function BrowseDrop({ open, setOpen, onPickPerson, onPickFocus, onPickYear, onPickHeritage, locale }: {
  open: string | null; setOpen: (v: string | null) => void;
  onPickPerson: (id: string) => void; onPickFocus: (id: string) => void; onPickYear: (y: number) => void; onPickHeritage: (id: string) => void; locale: Locale;
}) {
  const id = "browse";
  const isOpen = open === id;
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(null), [setOpen]);
  usePopupKeys(isOpen, close, rootRef, btnRef);
  const itemCls = "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12px] font-semibold transition-colors hover:bg-[#f2e3c8]";
  function Card({ title, children }: { title: string; children: React.ReactNode }) {
    return (
      <div role="group" aria-label={title} className="rounded-lg border p-2" style={{ borderColor: LINE, background: "rgba(255,255,255,.4)" }}>
        <div aria-hidden className="px-1 pb-1 text-[10.5px] font-extrabold uppercase tracking-wider" style={{ color: "#80603b" }}>{title}</div>
        <div className="max-h-[240px] overflow-y-auto">{children}</div>
      </div>
    );
  }
  function Groups({ groups, onPick, type, itemType = "person" }: { groups: Group[]; onPick: (pid: string) => void; type?: string; itemType?: "person" | "heritage" }) {
    return (
      <>
        {groups.map((g) => (
          <div key={g.key} className="mb-1">
            <div className="px-1 pt-1 text-[10px] font-bold" style={{ color: "#a07d4e" }}>{type ? tl(locale, type, g.key, g.label) : g.label} <span className="opacity-55">{g.people.length}</span></div>
            {g.people.map((p) => (
              <button key={p.id} onClick={() => onPick(p.id)} className={itemCls} style={{ color: "#3e2c1d" }}>
                <span className="truncate">{localName(locale, itemType, p.id, p.name)}</span>{p.year > 0 && <span className="text-[10px] opacity-50">{p.year}</span>}
              </button>
            ))}
          </div>
        ))}
      </>
    );
  }
  return (
    <div ref={rootRef} className="relative" onMouseEnter={() => setOpen(id)} onMouseLeave={() => setOpen(isOpen ? null : open)}>
      <button ref={btnRef} onClick={() => setOpen(isOpen ? null : id)} aria-expanded={isOpen} aria-controls="browse-panel"
        className={clsx("flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors", isOpen ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white")}>
        {t(locale, "nav.browse")}<span aria-hidden className="text-[8px] opacity-70">▾</span>
      </button>
      {isOpen && (
        <div id="browse-panel" className="absolute right-0 top-full z-50 pt-2" style={{ width: "min(880px,94vw)" }}>
          <div className="rounded-xl border p-3 shadow-xl" style={{ background: PANEL, borderColor: LINE, maxHeight: "76vh", overflowY: "auto" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px,1fr))", gap: 10 }}>
              <Card title={t(locale, "browse.eras")}>
                {ERAS.map((e) => (
                  <button key={e.key} onClick={() => onPickYear(Math.round((e.from + e.to) / 2))} className={itemCls} style={{ color: "#3e2c1d" }}>
                    <span className="truncate">{tl(locale, "era", e.key, e.label)}</span><span className="text-[10px] opacity-55">{Math.round((e.from + e.to) / 2)}{locale === "ko" ? "년" : ""}</span>
                  </button>
                ))}
              </Card>
              <Card title={t(locale, "browse.cemeteries")}>
                {CEMETERIES.map((c) => (
                  <button key={c.id} onClick={() => onPickFocus(c.id)} className={itemCls} style={{ color: "#3e2c1d" }}><span className="truncate">{localName(locale, "place", c.id, c.name)}</span></button>
                ))}
              </Card>
              <Card title={t(locale, "browse.heritage")}><Groups groups={HERITAGE_GROUPS} onPick={onPickHeritage} type="htregion" itemType="heritage" /></Card>
              <Card title={t(locale, "browse.denom")}><Groups groups={DENOM_GROUPS} onPick={onPickPerson} type="denom" /></Card>
              <Card title={t(locale, "browse.country")}><Groups groups={COUNTRY_GROUPS} onPick={onPickPerson} type="country" /></Card>
              <Card title={t(locale, "browse.role")}><Groups groups={ROLE_GROUPS} onPick={onPickPerson} type="role" /></Card>
              <Card title={t(locale, "browse.region")}><Groups groups={REGION_GROUPS} onPick={onPickPerson} type="region" /></Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PAGES = [
  { href: "/story", key: "nav.story" },
  { href: "/journey", key: "nav.journey" },
  { href: "/", key: "nav.map" },
  { href: "/dictionary", key: "nav.dictionary" },
  { href: "/flow", key: "nav.flow" },
  { href: "/span", key: "nav.span" },
  { href: "/research", key: "nav.research" },
  { href: "/interviews", key: "nav.interviews" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { locale } = useLocale();
  const [open, setOpen] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileRoot = useRef<HTMLElement>(null);
  const mobileBtn = useRef<HTMLButtonElement>(null);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  usePopupKeys(mobileOpen, closeMobile, mobileRoot, mobileBtn);

  const goPerson = (pid: string) => { router.push(`/?person=${pid}`); setOpen(null); };
  const goFocus = (placeId: string) => { router.push(`/?focus=${placeId}`); setOpen(null); };
  const goYear = (y: number) => { router.push(`/?y=${y}`); setOpen(null); };
  const goHeritage = (hid: string) => { router.push(`/?heritage=${hid}`); setOpen(null); };

  return (
    <header
      ref={mobileRoot}
      className="sticky top-0 z-[1000] flex h-16 items-center justify-between gap-4 px-5 sm:px-7"
      style={{ background: "linear-gradient(180deg,#3a2a1c 0%,#2e2218 100%)", borderBottom: "1px solid rgba(255,248,236,0.08)", boxShadow: "0 4px 20px rgba(38,25,10,0.35)" }}
    >
      <Link href="/story" className="flex min-w-0 flex-none items-center">
        <span className="block min-w-0">
          <span className="font-display block truncate text-[16px] font-extrabold leading-tight tracking-tight text-white sm:text-[17px]">Missionaries from Aunae</span>
          <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">Dreamy School</span>
        </span>
      </Link>

      <nav className="flex items-center gap-0.5">
        {/* 데스크톱 내비(좁은 화면에선 햄버거로) */}
        <div className="hidden items-center gap-0.5 lg:flex">
          {PAGES.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href}
                className={clsx("rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors", active ? "bg-white/12 text-white" : "text-white/55 hover:bg-white/8 hover:text-white")}>
                {t(locale, item.key)}
              </Link>
            );
          })}
          <span className="mx-1.5 h-5 w-px bg-white/15" />
          <BrowseDrop open={open} setOpen={setOpen} onPickPerson={goPerson} onPickFocus={goFocus} onPickYear={goYear} onPickHeritage={goHeritage} locale={locale} />
        </div>

        <LocaleToggle />

        {/* 설정 ⚙ — 전 페이지(헤더 우측 끝). 지도 전용 항목은 지도 페이지에서만 노출 */}
        <MapSettingsButton />

        {/* 모바일 햄버거 */}
        <button ref={mobileBtn} onClick={() => setMobileOpen((v) => !v)} aria-label={t(locale, "nav.browse")} aria-expanded={mobileOpen} aria-controls="mobile-menu"
          className="ml-0.5 flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white lg:hidden">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">{mobileOpen ? <><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></> : <><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></>}</svg>
        </button>
      </nav>

      {/* 모바일 메뉴 패널 */}
      {mobileOpen && (
        <div id="mobile-menu" className="absolute left-0 right-0 top-16 z-[999] border-t border-white/10 px-4 py-3 lg:hidden" style={{ background: "linear-gradient(180deg,#2e2218,#3a2a1c)", boxShadow: "0 12px 28px rgba(38,25,10,.45)" }}>
          <div className="flex flex-col gap-1">
            {PAGES.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}
                  className={clsx("rounded-lg px-3 py-2.5 text-[15px] font-bold transition-colors", active ? "bg-white/14 text-white" : "text-white/65 hover:bg-white/8 hover:text-white")}>
                  {t(locale, item.key)}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
