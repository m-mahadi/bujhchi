"use client";

import { useState } from "react";

import styles from "./batch-detail.module.css";

// Invite students to install the app + join the batch. On phones the native
// share sheet (navigator.share) covers WhatsApp / Messenger / Telegram / SMS in
// one tap — no per-app integration. Desktop (no share sheet, or share cancelled)
// falls back to copy + direct WhatsApp/Telegram links.
// ponytail: the OS share sheet IS the multi-messenger integration.
export function ShareAppButton({ joinCode }: { joinCode: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  function downloadUrl() {
    // Client component, but App Router still SSRs it — guard window so the
    // render-time wa/tg links below don't crash on the server.
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/download`;
  }

  function message() {
    return `Join my class on Bujhchi 📚\n\n1) Install the app: ${downloadUrl()}\n2) Open it and enter batch code: ${joinCode}`;
  }

  async function share() {
    const text = message();
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: "Join my Bujhchi class", text });
        return;
      } catch (err) {
        // User dismissed the share sheet — leave them be, don't pop the fallback.
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    setOpen(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const wa = `https://wa.me/?text=${encodeURIComponent(message())}`;
  const tg = `https://t.me/share/url?url=${encodeURIComponent(downloadUrl())}&text=${encodeURIComponent(message())}`;

  return (
    <div className={styles.shareWrap}>
      <button type="button" className="btn btn-primary btn-sm" onClick={share}>
        Share app with students
      </button>
      {open ? (
        <div className={styles.shareFallback}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
            {copied ? "Copied" : "Copy invite"}
          </button>
          <a className="btn btn-ghost btn-sm" href={wa} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <a className="btn btn-ghost btn-sm" href={tg} target="_blank" rel="noreferrer">
            Telegram
          </a>
        </div>
      ) : null}
    </div>
  );
}
