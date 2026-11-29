export function fixtureCookie(actor, base) {
  const session = {
    access_token: actor.token,
    refresh_token: "fixture-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id: actor.id,
      aud: "authenticated",
      role: "authenticated",
      email: actor.email,
      app_metadata: {},
      user_metadata: { full_name: actor.name },
    },
  };
  return {
    name: "sb-127-auth-token",
    value:
      "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"),
    url: base,
    httpOnly: true,
  };
}
