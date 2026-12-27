"use client";

import { useParams } from "next/navigation";
import {
  DashboardSkeleton,
  Skeleton,
} from "@/components/management/ui/skeleton";
import { useAnimationSettings } from "@/components/motion/animation-provider";

export default function Loading() {
  const { locale } = useParams();
  const { appearanceVersion } = useAnimationSettings();
  const label = locale === "he" ? "טוענים את החשבון…" : "Loading your account…";
  if (appearanceVersion !== "2") {
    return (
      <section className="miro-section">
        <div className="miro-container">
          <DashboardSkeleton label={label} />
        </div>
      </section>
    );
  }

  return (
    <section
      className="miro-section account-dashboard"
      aria-busy="true"
      data-route-loading="true"
    >
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="miro-container space-y-6" aria-hidden="true">
        <div className="miro-card account-profile-header flex items-center">
          <Skeleton width="3.5rem" height="3.5rem" />
          <Skeleton width="sm" height="1.5rem" />
        </div>
        <div className="account-summary grid">
          {Array.from({ length: 4 }, (_, i) => (
            <div className="miro-card grid gap-2 p-4" key={i}>
              <Skeleton width="md" />
              <Skeleton width="sm" height="1.45rem" />
            </div>
          ))}
        </div>
        <div className="account-forms grid">
          {[2, 1].map((fields) => (
            <div className="miro-card grid gap-4 p-5" key={fields}>
              <Skeleton width="md" height="1.5rem" />
              {Array.from({ length: fields }, (_, i) => (
                <div className="grid gap-2" key={i}>
                  <Skeleton width="sm" />
                  <Skeleton
                    width="full"
                    height={fields === 1 ? "8.25rem" : "2.9rem"}
                  />
                </div>
              ))}
              <Skeleton width="8rem" height="2.75rem" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
