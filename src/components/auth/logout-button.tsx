"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { invalidateAccountSession } from "@/lib/account-session";

export function useLogout(locale: "he" | "en") {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function logout(onSuccess: () => void) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok || (await response.json())?.success !== true) {
        throw new Error("Unconfirmed logout");
      }
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    invalidateAccountSession();
    onSuccess();
  }
  const error = failed
    ? locale === "he"
      ? "לא ניתן לאשר את ההתנתקות. נסו שוב."
      : "We could not confirm logout. Please try again."
    : null;
  return { busy, error, logout };
}

export function LogoutButton({
  label,
  locale = "he",
}: {
  label: string;
  locale?: "he" | "en";
}) {
  const { busy, error, logout } = useLogout(locale);

  return (
    <>
      <button
        type="button"
        className="miro-button miro-button-secondary"
        onClick={() =>
          logout(() => window.location.replace(`/${locale}/login`))
        }
        disabled={busy}
      >
        <LogOut className="account-action-icon" size={17} aria-hidden="true" />
        {busy ? "..." : label}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
