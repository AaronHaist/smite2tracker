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

function silverBadge(rank) {
  const tier = String(rank || "").split(/\s+/)[0].toLowerCase();
  return tier === "silver" ? "/art/ranks/silver-shield.png" : null;
}

export function rankArt(rank, remote) {
  if (remote && !/teal|circle/i.test(remote)) return remote;
  return silverBadge(rank);
}

export function rankShield(rank) {
  return silverBadge(rank);
}
