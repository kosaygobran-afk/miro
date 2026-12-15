"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/i18n";
import type { StaffMember } from "./types";
import { requestsQueueCopy as copy } from "./copy";

export function useRequestStaff(locale: Locale) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffError, setStaffError] = useState("");

  // Active assignees use bounded API pages; do not lose choices after row 100.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      (["admin", "ceo"] as const).map(async (role) => {
        const members: StaffMember[] = [];
        let offset = 0;
        while (!controller.signal.aborted) {
          const response = await fetch(
            `/api/management/users?role=${role}&status=active&limit=100&offset=${offset}`,
            { cache: "no-store", signal: controller.signal },
          );
          if (!response.ok) throw new Error("Staff directory unavailable");
          const data = await response.json();
          const page = Array.isArray(data.users)
            ? (data.users as StaffMember[])
            : [];
          members.push(...page);
          offset += page.length;
          if (page.length < 100 || offset >= (data.totalCount ?? offset)) break;
        }
        return members;
      }),
    )
      .then((lists) => {
        if (controller.signal.aborted) return;
        const byId = new Map<string, StaffMember>();
        for (const list of lists) {
          for (const user of list) {
            if (!byId.has(user.id)) {
              byId.set(user.id, {
                id: user.id,
                // The users API returns full_name; keep profile-ready fallbacks.
                name:
                  (user as unknown as { full_name?: string }).full_name ||
                  user.name ||
                  user.email ||
                  user.id.slice(0, 8),
                email: user.email ?? "",
                role: user.role,
              });
            }
          }
        }
        setStaff([...byId.values()]);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStaffError(copy.staffError[locale]);
        }
      });
    return () => controller.abort();
  }, [locale]);

  return { staff, staffError };
}
