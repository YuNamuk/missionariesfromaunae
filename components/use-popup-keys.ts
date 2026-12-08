"use client";
import { useEffect, type RefObject } from "react";

/**
 * 헤더 팝업(둘러보기·언어 선택 등)의 키보드 규칙을 한 곳에서.
 *  · Escape → 닫고 여닫는 버튼으로 초점 복귀
 *  · 바깥 클릭 → 닫기
 *  · 초점이 팝업 밖으로 나가면(Tab) → 닫기
 */
export function usePopupKeys(open: boolean, close: () => void, root: RefObject<HTMLElement | null>, trigger: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close();
      trigger.current?.focus();
    };
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) close(); };
    const onFocus = (e: FocusEvent) => { if (root.current && e.target instanceof Node && !root.current.contains(e.target)) close(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open, close, root, trigger]);
}
