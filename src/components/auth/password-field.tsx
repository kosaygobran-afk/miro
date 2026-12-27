"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import type { Locale } from "@/lib/i18n";
import styles from "./password-field.module.css";

interface PasswordFieldProps {
  locale: Locale;
  label: string;
  name?: string;
  hint?: string;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
  disabled?: boolean;
  minLength?: number;
}

export function PasswordField({
  locale,
  label,
  name = "password",
  hint,
  autoComplete,
  autoFocus,
  disabled,
  minLength,
}: PasswordFieldProps) {
  const id = useId();
  const helpId = useId();
  const [revealed, setRevealed] = useState(false);
  const Icon = revealed ? EyeOff : Eye;
  const toggleLabel = revealed
    ? locale === "he"
      ? "הסתרת סיסמה"
      : "Hide password"
    : locale === "he"
      ? "הצגת סיסמה"
      : "Show password";

  return (
    <div className="auth-password">
      <label htmlFor={id} className="mb-2 block font-bold text-foreground">
        {label}
      </label>
      {hint && (
        <span className="auth-password-hint" id={helpId}>
          {hint}
        </span>
      )}
      <div className={styles.control}>
        <input
          id={id}
          className={`miro-input ${styles.input}`}
          type={revealed ? "text" : "password"}
          name={name}
          aria-describedby={hint ? helpId : undefined}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          disabled={disabled}
          minLength={minLength}
          required
        />
        <button
          type="button"
          className={styles.toggle}
          aria-label={
            name === "confirmPassword"
              ? revealed
                ? locale === "he"
                  ? "הסתרת אישור הסיסמה"
                  : "Hide password confirmation"
                : locale === "he"
                  ? "הצגת אישור הסיסמה"
                  : "Show password confirmation"
              : toggleLabel
          }
          aria-controls={id}
          disabled={disabled}
          onClick={() => setRevealed((current) => !current)}
        >
          <Icon size={19} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
