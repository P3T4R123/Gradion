"use client";

import { TOAST_COOKIE_NAME } from "@/lib/toast-constants";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type ToastDetail = {
  message?: string;
};

function getToastFromCookies() {
  if (typeof document === "undefined") return "";
  const key = `${TOAST_COOKIE_NAME}=`;
  const parts = document.cookie.split(";").map((item) => item.trim());
  const match = parts.find((item) => item.startsWith(key));
  if (!match) return "";
  const encoded = match.slice(key.length);
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

function clearToastCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `${TOAST_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function GlobalToast() {
  const pathname = usePathname();
  const [message, setMessage] = useState("");
  const [visible, setVisible] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  function showToast(nextMessage: string) {
    if (!nextMessage) return;
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
    }
    setMessage(nextMessage);
    setVisible(true);
    timeoutRef.current = window.setTimeout(() => {
      setVisible(false);
    }, 3600);
  }

  useEffect(() => {
    function consumeCookieToast() {
      const cookieMessage = getToastFromCookies();
      if (!cookieMessage) return;
      showToast(cookieMessage);
      clearToastCookie();
    }

    consumeCookieToast();
    const intervalId = window.setInterval(consumeCookieToast, 800);
    return () => window.clearInterval(intervalId);
  }, [pathname]);

  useEffect(() => {
    function onToastEvent(event: Event) {
      const custom = event as CustomEvent<ToastDetail>;
      const nextMessage = String(custom.detail?.message ?? "").trim();
      if (!nextMessage) return;
      showToast(nextMessage);
    }
    window.addEventListener("gbm:toast", onToastEvent);
    return () => {
      window.removeEventListener("gbm:toast", onToastEvent);
      if (timeoutRef.current) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  if (!visible || !message) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex max-w-[calc(100vw-2rem)] justify-end">
      <div className="app-toast" role="status" aria-live="polite">
        <span className="app-toast-dot" aria-hidden="true" />
        <span className="app-toast-message">{message}</span>
        <button
          type="button"
          className="tertiary app-toast-dismiss !px-2.5 !py-1 text-xs"
          onClick={() => setVisible(false)}
        >
          Zatvori
        </button>
      </div>
    </div>
  );
}
