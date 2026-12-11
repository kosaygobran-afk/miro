import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { hasSameOrigin } from "@/lib/request-origin";
import { authErrorMessage, isAuthRateLimited } from "@/lib/auth-feedback";
import { getMessages, type Locale } from "@/lib/i18n";
import { passwordRecoveryRedirect } from "@/lib/password-recovery";
import { readBoundedBody } from "@/lib/commerce/http";
import { deliverMockEmail } from "@/lib/email/transport";

const resendInput = z.object({
  email: z.string().trim().max(254).email(),
  locale: z.enum(["en", "he"]),
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !hasSameOrigin(request))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // An open tab from an earlier deployment may still use the legacy URL.
  const search = new URL(request.url).searchParams;
  const legacyLocale = search.get("locale") === "en" ? "en" : "he";
  const legacy = { email: search.get("email"), locale: legacyLocale };
  let input: unknown = legacy;
  if (request.body) {
    try {
      input = JSON.parse(await readBoundedBody(request, 2048));
    } catch {
      input = null;
    }
  }
  const parsed = resendInput.safeParse(input);
  if (!parsed.success) {
    const locale: Locale =
      input &&
      typeof input === "object" &&
      "locale" in input &&
      input.locale === "en"
        ? "en"
        : legacyLocale;
    return NextResponse.json(
      { error: getMessages(locale).pages.auth.feedback.invalidEmail },
      { status: 400 },
    );
  }

  const { email, locale } = parsed.data;
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: passwordRecoveryRedirect(origin, locale),
  });

  if (error) {
    const message = authErrorMessage(locale, error, "resendFailed");
    if (isAuthRateLimited(error))
      return NextResponse.json(
        { error: "rate_limited", code: "rate_limited", message },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    console.error("Password resend failed", error.code);
    return NextResponse.json({ error: message }, { status: 400 });
  }

  await deliverMockEmail(email, { kind: "password_reset_requested", locale });
  return NextResponse.json({ success: true });
}
