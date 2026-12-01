// Lecture de l'état de la partie dans la RAM de Pokémon Rouge Feu (France).
//
// Les structures viennent de la décompilation pret/pokefirered. Les adresses
// fixes ont été vérifiées sur la ROM du serveur (AGB-BPRF, « POKEMON FIRE »)
// en recoupant les données lues : pointeurs de sauvegarde, équipe et Pokédex.
//
// Ce module ne fait que décoder des octets : la lecture est injectée
// (`readRange(adresse, longueur) -> Buffer`), ce qui le rend testable sans
// émulateur. Il n'écrit jamais dans la mémoire.

// IWRAM : pointeurs vers les blocs de sauvegarde. Le jeu déplace ces blocs
// (décalage aléatoire) à chaque changement de carte : il faut relire les
// pointeurs à chaque fois.
const SAVEBLOCK1_PTR = 0x03004f58;
const SAVEBLOCK2_PTR = 0x03004f5c;

// EWRAM : équipe en cours (adresses fixes).
const PARTY_COUNT_ADDR = 0x02024029;
const PARTY_ADDR = 0x02024284;
const PARTY_SIZE = 6;
const PARTY_MON_SIZE = 100;
const PARTY_READ_LENGTH = PARTY_ADDR + PARTY_SIZE * PARTY_MON_SIZE - PARTY_COUNT_ADDR;

const EWRAM_START = 0x02000000;
const EWRAM_END = 0x02040000;
// gSaveBlock1 suit gSaveBlock2 (0xF24 octets) et sa marge de 0x80 octets ; les
// deux pointeurs reçoivent le même décalage, donc leur écart est constant.
const SAVEBLOCK1_MINUS_2 = 0xfa4;

// SaveBlock2
const SB2_READ_LENGTH = 0x90;
const SB2_PLAYTIME_HOURS = 0x0e;
const SB2_PLAYTIME_MINUTES = 0x10;
const SB2_DEX_OWNED = 0x28;
const SB2_DEX_SEEN = 0x5c;
const DEX_FLAG_BYTES = 0x34;

// SaveBlock1
const SB1_LOCATION = 0x04; // mapGroup, mapNum
const SB1_FLAGS = 0x0ee0;
// Drapeaux système 0x820 à 0x847 : badges, Pokédex, Panthéon, Pokédex national.
const SYS_FLAGS_FIRST = 0x820;
const SYS_FLAGS_BYTES = 5;

const FLAG = {
  BADGE01: 0x820,
  POKEMON_GET: 0x828,
  POKEDEX_GET: 0x829,
  GAME_CLEAR: 0x82c,
  NATIONAL_DEX: 0x840,
};
const BADGE_COUNT = 8;

const SPECIES_EGG = 412;
const MAX_SPECIES = 411;
const NATIONAL_DEX_COUNT = 386;

// Position de la sous-structure « croissance » (espèce) selon personality % 24.
const GROWTH_POSITION = [0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3, 1, 1, 2, 3, 2, 3];

const inEwram = (address, length = 0) => address >= EWRAM_START && address + length <= EWRAM_END;

function countBits(bytes) {
  let total = 0;
  for (const byte of bytes) {
    let b = byte;
    while (b) {
      total += b & 1;
      b >>= 1;
    }
  }
  return total;
}

// Numéros (base 1) des bits à 1 : drapeaux du Pokédex indexés par n° national.
function setBits(bytes, limit = bytes.length * 8) {
  const out = [];
  for (let i = 0; i < limit; i += 1) {
    if (bytes[i >> 3] & (1 << (i & 7))) out.push(i + 1);
  }
  return out;
}

function flagIsSet(sysFlags, flag) {
  const index = flag - SYS_FLAGS_FIRST;
  return Boolean(sysFlags[index >> 3] & (1 << (index & 7)));
}

// Déchiffre un Pokémon d'équipe (100 octets). Renvoie null si les données
// sont incohérentes (somme de contrôle fausse : copie en cours, par exemple).
function decodePartyMon(buf) {
  const personality = buf.readUInt32LE(0x00);
  const otId = buf.readUInt32LE(0x04);
  const flags = buf[0x13];
  const checksum = buf.readUInt16LE(0x1c);
  const key = (personality ^ otId) >>> 0;
  const secure = Buffer.alloc(48);
  for (let i = 0; i < 48; i += 4) {
    secure.writeUInt32LE((buf.readUInt32LE(0x20 + i) ^ key) >>> 0, i);
  }
  let sum = 0;
  for (let i = 0; i < 48; i += 2) sum = (sum + secure.readUInt16LE(i)) & 0xffff;
  if (sum !== checksum) return null;

  const growth = GROWTH_POSITION[personality % 24] * 12;
  const isBadEgg = Boolean(flags & 0x01);
  const isEgg = Boolean(flags & 0x04);
  const species = isBadEgg ? SPECIES_EGG : secure.readUInt16LE(growth);
  if (species < 1 || species > SPECIES_EGG) return null;
  return { personality, species, isEgg: isEgg || species === SPECIES_EGG, level: buf[0x54] };
}

function decodeParty(bytes) {
  const count = bytes[0];
  if (count > PARTY_SIZE) return null;
  const party = [];
  const start = PARTY_ADDR - PARTY_COUNT_ADDR;
  for (let i = 0; i < count; i += 1) {
    const offset = start + i * PARTY_MON_SIZE;
    const mon = decodePartyMon(bytes.subarray(offset, offset + PARTY_MON_SIZE));
    if (!mon) return null;
    party.push(mon);
  }
  return party;
}

// Lit un état cohérent de la partie, ou renvoie { ok: false, reason }.
// Lectures en série : le serveur Lua de mGBA-http traite les requêtes une par une.
async function readGameState(readRange) {
  const pointers = await readRange(SAVEBLOCK1_PTR, 8);
  const sb1 = pointers.readUInt32LE(0);
  const sb2 = pointers.readUInt32LE(4);
  if (!inEwram(sb1, SB1_FLAGS + 0x200) || !inEwram(sb2, SB2_READ_LENGTH) || sb1 - sb2 !== SAVEBLOCK1_MINUS_2) {
    return { ok: false, reason: "pointeurs de sauvegarde invalides (écran titre ?)" };
  }

  const block2 = await readRange(sb2, SB2_READ_LENGTH);
  const location = await readRange(sb1 + SB1_LOCATION, 2);
  const sysFlags = await readRange(sb1 + SB1_FLAGS + SYS_FLAGS_FIRST / 8, SYS_FLAGS_BYTES);
  const partyBytes = await readRange(PARTY_COUNT_ADDR, PARTY_READ_LENGTH);

  // Les blocs ont pu bouger pendant la lecture (changement de carte).
  const after = await readRange(SAVEBLOCK1_PTR, 8);
  if (!after.equals(pointers)) return { ok: false, reason: "blocs de sauvegarde déplacés pendant la lecture" };

  const party = decodeParty(partyBytes);
  if (!party) return { ok: false, reason: "équipe illisible (copie en cours ?)" };
  if (block2[0] === 0 || block2[0] === 0xff) return { ok: false, reason: "pas de partie chargée" };

  const owned = block2.subarray(SB2_DEX_OWNED, SB2_DEX_OWNED + DEX_FLAG_BYTES);
  const seen = block2.subarray(SB2_DEX_SEEN, SB2_DEX_SEEN + DEX_FLAG_BYTES);
  const badges = [];
  for (let i = 0; i < BADGE_COUNT; i += 1) if (flagIsSet(sysFlags, FLAG.BADGE01 + i)) badges.push(i + 1);

  return {
    ok: true,
    state: {
      badges,
      story: {
        pokemon: flagIsSet(sysFlags, FLAG.POKEMON_GET),
        pokedex: flagIsSet(sysFlags, FLAG.POKEDEX_GET),
        hallOfFame: flagIsSet(sysFlags, FLAG.GAME_CLEAR),
        nationalDex: flagIsSet(sysFlags, FLAG.NATIONAL_DEX),
      },
      dexCaught: setBits(owned, NATIONAL_DEX_COUNT),
      dexSeenCount: countBits(seen),
      party: party.map(({ personality, species, isEgg, level }) => ({ personality, species, isEgg, level })),
      map: { group: location[0], num: location[1] },
      playTime: { hours: block2.readUInt16LE(SB2_PLAYTIME_HOURS), minutes: block2[SB2_PLAYTIME_MINUTES] },
    },
  };
}

module.exports = {
  SAVEBLOCK1_PTR,
  SAVEBLOCK2_PTR,
  PARTY_COUNT_ADDR,
  PARTY_ADDR,
  SAVEBLOCK1_MINUS_2,
  SB1_FLAGS,
  SYS_FLAGS_FIRST,
  SB2_DEX_OWNED,
  SPECIES_EGG,
  MAX_SPECIES,
  GROWTH_POSITION,
  decodePartyMon,
  decodeParty,
  readGameState,
};
