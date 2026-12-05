import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { ColorModeProvider } from "@/components/color-mode";
import { LocaleProvider } from "@/components/locale-mode";
import { MapSettingsProvider } from "@/components/map-settings";
import { VisitTracker } from "@/components/visit-tracker";
import { SkipLink } from "@/components/skip-link";
import { getLocale } from "@/lib/i18n/server";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://missionaries-khaki.vercel.app";
const DESC =
  "한국 초기 개신교 선교사(1882–1935)를 지도·연표·관계망으로 한눈에 살펴보는 디지털 아카이브. 양화진·선교 묘역·선교 유적지와 인물 이야기.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Missionaries from Aunae · Dreamy School",
    template: "%s · Missionaries from Aunae",
  },
  description: DESC,
  applicationName: "Missionaries from Aunae",
  keywords: [
    "조선 선교사", "한국 개신교 역사", "초기 선교사", "양화진", "선교 묘역", "선교 유적지",
    "언더우드", "아펜젤러", "평양 대부흥", "한국 선교", "아우내", "missionaries to Korea", "Missionaries from Aunae", "Korean church history",
  ],
  authors: [{ name: "Missionaries from Aunae" }],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "Missionaries from Aunae",
    title: "Missionaries from Aunae · Dreamy School",
    description: DESC,
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "Missionaries from Aunae · Dreamy School",
    description: DESC,
  },
};

export const viewport: Viewport = {
  themeColor: "#2e2218",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        {/* 웹폰트: 본문·UI = Pretendard, 서정 지면 = 고운돋움, 라틴 디스플레이 = Nunito */}
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.css" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,600&family=Nunito+Sans:ital,opsz,wght@0,6..12,400;0,6..12,500;0,6..12,600;0,6..12,700;1,6..12,400&family=Gowun+Dodum&display=swap" />
      </head>
      <body>
        <LocaleProvider initialLocale={locale}>
          <ColorModeProvider>
            <MapSettingsProvider>
              <SkipLink />
              <Suspense fallback={<div style={{ height: "4rem", background: "#2e2218" }} />}>
                <SiteHeader />
              </Suspense>
              <main id="main-content">{children}</main>
              <VisitTracker />
            </MapSettingsProvider>
          </ColorModeProvider>
        </LocaleProvider>
        {/* 드리미 포털 방문 신호(포털 앱 9) — 로그인 없는 방문까지 포털이 센다. main 에 바로 올리는 앱이라 포털이 넣어 주지 않으므로 코드에 둔다. 디자인을 바꿔도 지우지 않는다. */}
        <script async src="https://stu.dreamyedu.net/api/platform/beacon/script?app=9" />
      </body>
    </html>
  );
}
