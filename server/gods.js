/** Base gods listed on the public Smitesource gods page (97). Aspects are not separate gods. */
const RAW = [
  ["Ah Puch", ["AhPuch"]],
  ["Achilles"],
  ["Agni"],
  ["Aladdin"],
  ["Amaterasu"],
  ["Anhur"],
  ["Anubis"],
  ["Aphrodite"],
  ["Apollo"],
  ["Ares"],
  ["Artemis"],
  ["Artio"],
  ["Athena"],
  ["Atlas"],
  ["Awilix"],
  ["Bacchus"],
  ["Baron Samedi", ["BaronSamedi"]],
  ["Bastet"],
  ["Bellona"],
  ["Cabrakan"],
  ["Cerberus"],
  ["Cernunnos"],
  ["Chaac"],
  ["Charon"],
  ["Chiron"],
  ["Chronos"],
  ["Cu Chulainn", ["CuChulainn", "Cú Chulainn", "CúChulainn"]],
  ["Cupid"],
  ["Da Ji", ["DaJi", "Daji"]],
  ["Danzaburou"],
  ["Discordia"],
  ["Eset"],
  ["Fenrir"],
  ["Ganesha"],
  ["Geb"],
  ["Gilgamesh"],
  ["Guan Yu", ["GuanYu"]],
  ["Hachiman"],
  ["Hades"],
  ["Hecate"],
  ["Heimdallr"],
  ["Hel"],
  ["Hercules"],
  ["Horus"],
  ["Hou Yi", ["HouYi"]],
  ["Hua Mulan", ["HuaMulan", "Mulan"]],
  ["Hun Batz", ["HunBatz"]],
  ["Ishtar"],
  ["Ix Chel", ["IxChel"]],
  ["Izanami"],
  ["Janus"],
  ["Jing Wei", ["JingWei"]],
  ["Jormungandr"],
  ["Kali"],
  ["Khepri"],
  ["Kukulkan"],
  ["Kumbhakarna"],
  ["Kuzenbo"],
  ["Loki"],
  ["Medusa"],
  ["Mercury"],
  ["Merlin"],
  ["Mordred"],
  ["Morgan Le Fay", ["MorganLeFay"]],
  ["Ne Zha", ["NeZha", "Nezha"]],
  ["Neith"],
  ["Nemesis"],
  ["Nike"],
  ["Nox"],
  ["Nu Wa", ["NuWa"]],
  ["Nut"],
  ["Odin"],
  ["Osiris"],
  ["Pele"],
  ["Poseidon"],
  ["Princess Bari", ["PrincessBari"]],
  ["Ra"],
  ["Rama"],
  ["Ratatoskr"],
  ["Ravana"],
  ["Scylla"],
  ["Sobek"],
  ["Sol"],
  ["Sun Wukong", ["SunWukong", "Wukong"]],
  ["Susano"],
  ["Sylvanus"],
  ["Thanatos"],
  ["The Morrigan", ["Morrigan", "TheMorrigan"]],
  ["Thor"],
  ["Tsukuyomi"],
  ["Ullr"],
  ["Vulcan"],
  ["Xbalanque"],
  ["Xing Tian", ["XingTian"]],
  ["Yemoja"],
  ["Ymir"],
  ["Zeus"],
];

export const GODS = RAW.map(([name, aliases = []]) => ({ name, aliases }));

export function fold(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      const cost = a[i] === b[j] ? 0 : 1;
      next.push(Math.min(next[j] + 1, prev[j + 1] + 1, prev[j] + cost));
    }
    prev = next;
  }
  return prev[b.length];
}

/** Match a scoreboard line to a god. Loose reads return null so the UI can say unknown. */
export function matchGod(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const words = text.split(/\s+/);
  if (words.length > 3) return null;
  const key = fold(text);
  if (key.length < 2) return null;

  let best = null;
  for (const god of GODS) {
    for (const label of [god.name, ...god.aliases]) {
      const candidate = fold(label);
      if (!candidate) continue;
      const distance = key === candidate ? 0 : levenshtein(key, candidate);
      const limit = candidate.length >= 12 ? 2 : candidate.length >= 5 ? 1 : 0;
      if (distance > limit) continue;
      if (!best || distance < best.distance) {
        best = { name: god.name, distance };
      }
    }
  }
  return best;
}
