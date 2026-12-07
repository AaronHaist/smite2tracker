const GODS = {
  sobek: "/art/gods/sobek.png",
  fenrir: "/art/gods/fenrir.png",
  pele: "/art/gods/pele.png",
  xbalanque: "/art/gods/xbalanque.png",
  mordred: "/art/gods/mordred.png",
};

function slug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function godArt(god, remote) {
  if (remote) return remote;
  return GODS[slug(god)] || null;
}

export function rankArt(rank, remote) {
  if (remote) return remote;
  const tier = String(rank || "").split(/\s+/)[0].toLowerCase();
  if (tier === "silver") return "/art/ranks/silver.png";
  return null;
}

export function rankShield(rank) {
  const tier = String(rank || "").split(/\s+/)[0].toLowerCase();
  if (tier === "silver") return "/art/ranks/silver-shield.png";
  return null;
}
