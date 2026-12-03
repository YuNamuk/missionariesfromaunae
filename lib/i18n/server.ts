import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, isLocale, localeFromAcceptLanguage, type Locale } from "./locale";

// 서버 컴포넌트에서 현재 로케일을 읽는다. cookies()를 호출하므로 이 함수를 쓰는
// 페이지는 동적 렌더로 전환된다(의도적 — 그 페이지만 영향).
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const v = store.get(LOCALE_COOKIE)?.value;
  if (isLocale(v)) return v;
  // 쿠키가 없으면(첫 방문) 브라우저 언어로 정한다. 서버가 정해야 클라이언트 첫 렌더와 어긋나지 않는다.
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
}
