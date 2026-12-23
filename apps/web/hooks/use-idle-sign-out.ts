"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { logout } from "@/lib/auth";
import { setActiveOrganizationSlug } from "@/lib/api";
import { useSessionStore } from "@/stores/session-store";

const IDLE_MS = 30 * 60 * 1000;
const LAST = "lh.lastActivity";

/**
 * Shared or public computer (signed in without "stay signed in"): after 30
 * minutes with nobody touching the page, the session is closed, even if the
 * tab stays open in a cybercafé. Activity in another tab counts too.
 */
export function useIdleSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const clear = useSessionStore((state) => state.clear);
  useEffect(() => {
    if (typeof document === "undefined" || !document.cookie.split("; ").includes("lh_short_session=1")) return;
    const mark = () => { try { localStorage.setItem(LAST, String(Date.now())); } catch { /* private mode */ } };
    let last = Date.now();
    const touch = () => { last = Date.now(); mark(); };
    mark();
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    const timer = window.setInterval(() => {
      let shared = last;
      try { shared = Math.max(last, Number(localStorage.getItem(LAST) ?? 0)); } catch { /* ignore */ }
      if (Date.now() - shared < IDLE_MS) return;
      window.clearInterval(timer);
      void logout().catch(() => null).finally(() => {
        clear();
        setActiveOrganizationSlug(null);
        queryClient.clear();
        router.replace("/login?reason=idle");
      });
    }, 30_000);
    return () => { events.forEach((name) => window.removeEventListener(name, touch)); window.clearInterval(timer); };
  }, [router, queryClient, clear]);
}
