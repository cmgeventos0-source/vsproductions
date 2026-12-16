"use client";

import { useEffect } from "react";

export function AutoDownloadTickets({ codes }: { codes: string[] }) {
  useEffect(() => {
    if (!codes || codes.length === 0) return;

    const storageKey = `auto_downloaded_${codes.join("_")}`;
    if (sessionStorage.getItem(storageKey)) return;
    sessionStorage.setItem(storageKey, "1");

    codes.forEach((code, index) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = `/api/ticket/download?code=${encodeURIComponent(code)}`;
        a.download = `boleta-${code}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, index * 600);
    });
  }, [codes]);

  return null;
}
