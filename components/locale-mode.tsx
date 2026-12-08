"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePopupKeys } from "@/components/use-popup-keys";
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES, LOCALE_NAME, LOCALE_SHORT, type Locale } from "@/lib/i18n/locale";
import { t } from "@/lib/i18n/ui";

// 전역 언어 상태. localStorage가 아니라 쿠키에 저장해 서버 컴포넌트도 같은 값을 읽는다.
// 토글 시 쿠키를 쓰고 router.refresh()로 서버 렌더 본문을 새 언어로 다시 받아온다.
type Ctx = { locale: Locale; setLocale: (v: Locale) => void; toggle: () => void };
const LocaleCtx = createContext<Ctx>({ locale: DEFAULT_LOCALE, setLocale: () => {}, toggle: () => {} });

export function LocaleProvider({ initialLocale, children }: { initialLocale: Locale; children: React.ReactNode }) {
  const router = useRouter();
  // 서버(app/layout.tsx의 getLocale: 쿠키 → Accept-Language)가 정한 값으로 시작한다.
  // 클라이언트에서 따로 추정해 바꾸면 Suspense 안의 헤더가 늦게 하이드레이션될 때 서버 HTML과 어긋난다(React #418).
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const apply = useCallback((v: Locale) => {
    setLocaleState(v);
    try {
      document.cookie = `${LOCALE_COOKIE}=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      document.documentElement.lang = v;
    } catch { /* ignore */ }
    // 서버 컴포넌트(본문 서사)를 새 언어로 다시 렌더.
    router.refresh();
  }, [router]);

  const setLocale = useCallback((v: Locale) => apply(v), [apply]);
  // 다음 언어로 순환(ko→en→mn→ko).
  const toggle = useCallback(() => {
    const i = LOCALES.indexOf(locale);
    apply(LOCALES[(i + 1) % LOCALES.length]);
  }, [apply, locale]);

  return <LocaleCtx.Provider value={{ locale, setLocale, toggle }}>{children}</LocaleCtx.Provider>;
}

export const useLocale = () => useContext(LocaleCtx);

/** 헤더의 언어 선택 — 드롭다운 리스트(언어 추가 대비). */
export function LocaleToggle() {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  usePopupKeys(open, close, ref, btnRef);
  // 열리면 현재 언어로 초점을 옮긴다. 위·아래 화살표로 이동(Tab도 됨).
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
  }, [open]);
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="locale-list"
        aria-label={t(locale, "lang.aria")}
        className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-extrabold text-white/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <span aria-hidden className="text-[11px]">🌐</span>
        {LOCALE_SHORT[locale]}
        <span aria-hidden className="text-[8px] opacity-70">▾</span>
      </button>
      {open && (
        <div id="locale-list" ref={listRef} onKeyDown={onListKey} className="absolute right-0 top-full z-50 mt-2 w-40 overflow-hidden rounded-xl border py-1 shadow-xl" style={{ background: "rgba(255,250,237,.99)", borderColor: "rgba(77,56,34,.18)" }}>
          {LOCALES.map((l) => {
            const on = l === locale;
            return (
              <button
                key={l}
                lang={l}
                aria-current={on ? "true" : undefined}
                onClick={() => { setLocale(l); setOpen(false); btnRef.current?.focus(); }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] font-bold transition-colors hover:bg-[#f2e3c8]"
                style={{ color: on ? "#9b3d2d" : "#3e2c1d", background: on ? "rgba(155,61,45,.07)" : "transparent" }}
              >
                <span>{LOCALE_NAME[l]}</span>
                <span className="text-[10.5px] opacity-60">{LOCALE_SHORT[l]}{on ? " ✓" : ""}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
