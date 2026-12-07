function sameName(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

/** Keep the last real roster on screen until a different live match replaces it. */
export function nextLobby(held, result) {
  if (!result?.ok || result.blocked || !result.profile) return held || null;
  const incoming = result.live?.matchId && result.match?.you?.length
    ? {
        query: result.query,
        matchId: result.live.matchId,
        match: result.match,
        summary: result.live,
        at: result.checkedAt || null,
        live: true,
      }
    : null;
  if (incoming) return incoming;
  if (held && sameName(held.query, result.query)) return { ...held, live: false };
  return null;
}
