"use client";

import { KeyRound, LockKeyhole, LogIn, UserRoundPlus } from "lucide-react";
import { useAnimationSettings } from "@/components/motion/animation-provider";

const icons = {
  login: LogIn,
  signup: UserRoundPlus,
  forgot: KeyRound,
  reset: LockKeyhole,
};

export function AuthIntro({
  mode,
  eyebrow,
  title,
  subtitle,
  guidance = subtitle,
}: {
  mode: keyof typeof icons;
  eyebrow: string;
  title: string;
  subtitle: string;
  guidance?: string;
}) {
  const { appearanceVersion } = useAnimationSettings();
  const Icon = icons[mode];
  const heading = (
    <>
      <p className="mb-3 text-sm font-black uppercase tracking-[0.24em] text-accent-text">
        {eyebrow}
      </p>
      <h1 className="text-3xl font-black">{title}</h1>
      <p className="mb-6 mt-2 text-muted-foreground">
        {appearanceVersion === "2" ? guidance : subtitle}
      </p>
    </>
  );
  if (appearanceVersion !== "2") return heading;
  return (
    <div className="auth-intro" data-mode={mode}>
      <span className="auth-symbol" aria-hidden="true">
        <Icon size={24} />
      </span>
      {heading}
    </div>
  );
}
