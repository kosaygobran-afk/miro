"use client";

import { useSyncExternalStore } from "react";

// The hardware platform doesn't change during a session.
const subscribePlatform = () => () => {};

export function SearchShortcut({ className }: { className?: string }) {
  const mac = useSyncExternalStore(
    subscribePlatform,
    () => /Mac|iPhone|iPad|iPod/.test(navigator.platform),
    () => false,
  );
  return (
    <kbd className={className} aria-hidden="true" dir="ltr">
      {mac ? "⌘ K" : "Ctrl K"}
    </kbd>
  );
}
