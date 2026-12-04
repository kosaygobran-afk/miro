"use client";

import { useSyncExternalStore } from "react";

type RecoveryStep = "check-email" | "login";
const storageKey = "miro.password-recovery.email";
const lifetimeMs = 30 * 60 * 1000;
type RecoveryEmail = { step: RecoveryStep; email: string; expiresAt: number };
let memory: RecoveryEmail | null = null;

export function rememberRecoveryEmail(step: RecoveryStep, email: string) {
  memory = { step, email, expiresAt: Date.now() + lifetimeMs };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(memory));
  } catch {
    // The open application can still carry the address between its pages.
  }
}

export function clearRecoveryEmail() {
  memory = null;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    // Tab storage is optional.
  }
}

function readRecoveryEmail(step: RecoveryStep) {
  try {
    const record =
      memory ??
      (JSON.parse(
        sessionStorage.getItem(storageKey) ?? "null",
      ) as RecoveryEmail | null);
    return record?.step === step &&
      typeof record.email === "string" &&
      record.expiresAt > Date.now()
      ? record.email
      : "";
  } catch {
    return "";
  }
}

const subscribe = () => () => {};

export function useRecoveryEmail(step: RecoveryStep, initialEmail = "") {
  return useSyncExternalStore(
    subscribe,
    () => initialEmail || readRecoveryEmail(step),
    () => initialEmail,
  );
}
