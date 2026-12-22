import { UserRound } from "lucide-react";
import { OverflowText } from "./overflow-text";

/** Use the supplied public name only. A missing name gets a neutral glyph. */
export function AccountIdentity({
  name,
  id,
  fallback,
}: {
  name: string | null | undefined;
  id: string;
  fallback: string;
}) {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return (
    <div className="mgmt-account-identity">
      <span aria-hidden="true" dir="auto">
        {initials || <UserRound size={16} />}
      </span>
      <div>
        <OverflowText text={name || fallback} />
        <bdi dir="ltr">{id.slice(0, 8)}…</bdi>
      </div>
    </div>
  );
}
