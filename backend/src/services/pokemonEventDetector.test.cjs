// Détection des événements Pokémon : décodage de la RAM, comparaison d'états
// et boucle de détection, avec une mémoire simulée (pas d'émulateur).
const test = require("node:test");
const assert = require("node:assert");
const memory = require("./pokemonMemory");
const { diffGameStates, isRegression } = require("./pokemonGameEvents");
const { createDetector, REGRESSION_LIMIT } = require("./pokemonEventDetector");
const { parseReadRange } = require("./mgbaClient");

// --- Fabrication d'une RAM simulée -------------------------------------------

// Pokémon d'équipe chiffré comme dans le jeu (100 octets).
function encodeMon({ personality, otId = 0x1234abcd, species, level = 5, egg = false }) {
  const buf = Buffer.alloc(100);
  buf.writeUInt32LE(personality >>> 0, 0x00);
  buf.writeUInt32LE(otId >>> 0, 0x04);
  buf[0x13] = 0x02 | (egg ? 0x04 : 0);
  const secure = Buffer.alloc(48);
  secure.writeUInt16LE(species, memory.GROWTH_POSITION[personality % 24] * 12);
  let sum = 0;
  for (let i = 0; i < 48; i += 2) sum = (sum + secure.readUInt16LE(i)) & 0xffff;
  buf.writeUInt16LE(sum, 0x1c);
  const key = (personality ^ otId) >>> 0;
  for (let i = 0; i < 48; i += 4) buf.writeUInt32LE((secure.readUInt32LE(i) ^ key) >>> 0, 0x20 + i);
  buf[0x54] = level;
  return buf;
}

const SB2 = 0x020245c8;

function setFlag(bytes, base, flag) {
  const index = flag - base;
  bytes[index >> 3] |= 1 << (index & 7);
}

// Construit une RAM à partir d'un état lisible.
function fakeRam({ badges = [], story = {}, dexCaught = [], party = [], offset = 0, sb1Minus2 = memory.SAVEBLOCK1_MINUS_2 }) {
  const sb2 = SB2 + offset;
  const sb1 = sb2 + sb1Minus2;
  const regions = [];
  const pointers = Buffer.alloc(8);
  pointers.writeUInt32LE(sb1, 0);
  pointers.writeUInt32LE(sb2, 4);
  regions.push([memory.SAVEBLOCK1_PTR, pointers]);

  const block2 = Buffer.alloc(0x90);
  block2[0] = 0xc6; // première lettre du nom du joueur
  block2.writeUInt16LE(12, 0x0e);
  for (const n of dexCaught) setFlag(block2.subarray(memory.SB2_DEX_OWNED), 1, n);
  regions.push([sb2, block2]);

  const block1 = Buffer.alloc(memory.SB1_FLAGS + 0x200);
  block1[4] = 3;
  block1[5] = 2;
  const sys = block1.subarray(memory.SB1_FLAGS + memory.SYS_FLAGS_FIRST / 8);
  for (const b of badges) setFlag(sys, memory.SYS_FLAGS_FIRST, 0x820 + b - 1);
  if (story.pokemon) setFlag(sys, memory.SYS_FLAGS_FIRST, 0x828);
  if (story.pokedex) setFlag(sys, memory.SYS_FLAGS_FIRST, 0x829);
  if (story.hallOfFame) setFlag(sys, memory.SYS_FLAGS_FIRST, 0x82c);
  if (story.nationalDex) setFlag(sys, memory.SYS_FLAGS_FIRST, 0x840);
  regions.push([sb1, block1]);

  const partyBlock = Buffer.alloc(memory.PARTY_ADDR - memory.PARTY_COUNT_ADDR + 600);
  partyBlock[0] = party.length;
  party.forEach((mon, i) => encodeMon(mon).copy(partyBlock, memory.PARTY_ADDR - memory.PARTY_COUNT_ADDR + i * 100));
  regions.push([memory.PARTY_COUNT_ADDR, partyBlock]);

  return async (address, length) => {
    for (const [start, bytes] of regions) {
      if (address >= start && address + length <= start + bytes.length) {
        return Buffer.from(bytes.subarray(address - start, address - start + length));
      }
    }
    throw new Error(`adresse hors RAM simulée : 0x${address.toString(16)}`);
  };
}

const STARTER = { personality: 0x2e8d6a16, species: 4, level: 5 };

// --- Décodage de la mémoire --------------------------------------------------

test("mémoire : retrouve l'espèce quel que soit l'ordre des sous-structures", () => {
  for (let order = 0; order < 24; order += 1) {
    const personality = 0x01000000 * 24 + order; // personality % 24 === order
    assert.equal(personality % 24, order);
    const mon = memory.decodePartyMon(encodeMon({ personality, species: 25, level: 12 }));
    assert.deepEqual(mon, { personality, species: 25, isEgg: false, level: 12 });
  }
});

test("mémoire : somme de contrôle fausse -> Pokémon rejeté", () => {
  const buf = encodeMon(STARTER);
  buf[0x30] ^= 0xff;
  assert.equal(memory.decodePartyMon(buf), null);
});

test("mémoire : lit badges, histoire, Pokédex et équipe", async () => {
  const readRange = fakeRam({
    badges: [1, 2],
    story: { pokemon: true, pokedex: true },
    dexCaught: [4, 16, 151],
    party: [STARTER, { personality: 77, species: 412, egg: true }],
    offset: 0x40,
  });
  const result = await memory.readGameState(readRange);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.badges, [1, 2]);
  assert.deepEqual(result.state.story, { pokemon: true, pokedex: true, hallOfFame: false, nationalDex: false });
  assert.deepEqual(result.state.dexCaught, [4, 16, 151]);
  assert.deepEqual(result.state.party.map((m) => [m.species, m.isEgg]), [[4, false], [412, true]]);
  assert.deepEqual(result.state.map, { group: 3, num: 2 });
});

test("mémoire : pointeurs incohérents (écran titre) -> lecture ignorée", async () => {
  const result = await memory.readGameState(fakeRam({ sb1Minus2: 0x10 }));
  assert.equal(result.ok, false);
});

test("mémoire : blocs déplacés pendant la lecture -> lecture ignorée", async () => {
  const before = fakeRam({ badges: [1] });
  const after = fakeRam({ badges: [1], offset: 0x20 });
  let pointerReads = 0;
  const readRange = async (address, length) => {
    if (address === memory.SAVEBLOCK1_PTR) pointerReads += 1;
    return (pointerReads > 1 ? after : before)(address, length);
  };
  const result = await memory.readGameState(readRange);
  assert.equal(result.ok, false);
  assert.match(result.reason, /déplacés/);
});

test("mgbaClient : décode la réponse de readrange et refuse une réponse tronquée", () => {
  assert.deepEqual([...parseReadRange("50,4f,0a", 3)], [0x50, 0x4f, 0x0a]);
  assert.throws(() => parseReadRange("50,4f", 3));
  assert.throws(() => parseReadRange("50,zz,0a", 3));
});

// --- Comparaison d'états -----------------------------------------------------

const base = {
  badges: [],
  story: { pokemon: true, pokedex: true, hallOfFame: false, nationalDex: false },
  dexCaught: [4],
  party: [{ personality: 1, species: 4, isEgg: false, level: 15 }],
};
const keys = (events) => events.map((e) => e.dedupeKey);

test("comparaison : badge et texte", () => {
  const events = diffGameStates(base, { ...base, badges: [1] });
  assert.deepEqual(keys(events), ["badge:1"]);
  assert.equal(events[0].text, "Badge Roche obtenu ! Victoire contre Pierre à l'arène d'Argenta (1/8).");
});

test("comparaison : nouvelles captures et palier du Pokédex", () => {
  const previous = { ...base, dexCaught: [1, 2, 3, 4, 5, 6, 7, 8, 9] };
  const events = diffGameStates(previous, { ...previous, dexCaught: [...previous.dexCaught, 25] });
  assert.deepEqual(keys(events), ["dex:caught:25", "dex:milestone:10"]);
  assert.equal(events[0].text, "Nouveau Pokémon au Pokédex : Pikachu (n° 025).");
});

test("comparaison : évolution et éclosion, pas d'événement pour un simple gain de niveau", () => {
  const next = {
    ...base,
    party: [
      { personality: 1, species: 5, isEgg: false, level: 16 },
      { personality: 2, species: 175, isEgg: false, level: 5 },
    ],
  };
  const previous = { ...base, party: [...base.party, { personality: 2, species: 412, isEgg: true, level: 5 }] };
  const events = diffGameStates(previous, next);
  assert.deepEqual(keys(events), ["evolution:1:5", "hatch:2"]);
  assert.equal(events[0].text, "Salamèche évolue en Reptincel !");

  const levelUp = { ...base, party: [{ ...base.party[0], level: 30 }] };
  assert.deepEqual(diffGameStates(base, levelUp), []);
});

test("comparaison : étapes de l'histoire", () => {
  const events = diffGameStates(base, { ...base, story: { ...base.story, hallOfFame: true } });
  assert.deepEqual(keys(events), ["story:hallOfFame"]);
});

test("comparaison : un retour en arrière est repéré", () => {
  assert.equal(isRegression({ ...base, badges: [1] }, base), true);
  assert.equal(isRegression(base, { ...base, badges: [1] }), false);
});

// --- Boucle de détection -----------------------------------------------------

function harness(initialStored = null) {
  let ram = fakeRam({ story: { pokemon: true, pokedex: true }, dexCaught: [4], party: [STARTER] });
  const published = [];
  const saved = [];
  let failNext = false;
  const detector = createDetector({
    readRange: (address, length) => ram(address, length),
    recordEvent: async (event) => {
      if (failNext) {
        failNext = false;
        throw new Error("base indisponible");
      }
      published.push(event.dedupeKey);
      return { id: published.length };
    },
    store: { load: async () => initialStored, save: async (state) => saved.push(state) },
    log: { log() {}, warn() {} },
  });
  return {
    detector,
    published,
    saved,
    setRam: (state) => { ram = fakeRam(state); },
    failOnce: () => { failNext = true; },
    ticks: async (n) => { for (let i = 0; i < n; i += 1) await detector.tick(); },
  };
}

const progress = (extra = {}) => ({ story: { pokemon: true, pokedex: true }, dexCaught: [4], party: [STARTER], ...extra });

test("détection : premier état = référence, sans rien publier", async () => {
  const h = harness();
  await h.ticks(3);
  assert.deepEqual(h.published, []);
  assert.equal(h.saved.length, 1);
});

test("détection : un changement n'est publié qu'après deux lectures identiques", async () => {
  const h = harness();
  await h.ticks(2);
  h.setRam(progress({ badges: [1] }));
  await h.detector.tick();
  assert.deepEqual(h.published, []);
  await h.detector.tick();
  assert.deepEqual(h.published, ["badge:1"]);
  await h.ticks(3);
  assert.deepEqual(h.published, ["badge:1"]);
});

test("détection : une lecture invalide entre deux bonnes ne publie rien", async () => {
  const h = harness();
  await h.ticks(2);
  h.setRam(progress({ badges: [1] }));
  await h.detector.tick();
  h.setRam({ sb1Minus2: 0 });
  await h.detector.tick();
  h.setRam(progress({ badges: [1] }));
  await h.detector.tick();
  assert.deepEqual(h.published, []);
  await h.detector.tick();
  assert.deepEqual(h.published, ["badge:1"]);
});

test("détection : échec de publication -> retenté au tour suivant", async () => {
  const h = harness();
  await h.ticks(2);
  h.setRam(progress({ badges: [1] }));
  await h.detector.tick();
  h.failOnce();
  await assert.rejects(h.detector.tick());
  assert.deepEqual(h.published, []);
  await h.detector.tick();
  assert.deepEqual(h.published, ["badge:1"]);
});

test("détection : après un redémarrage, publie ce qui s'est passé pendant la coupure", async () => {
  const stored = { badges: [], story: { pokemon: true, pokedex: true, hallOfFame: false, nationalDex: false }, dexCaught: [4], party: [{ personality: STARTER.personality, species: 4, isEgg: false, level: 5 }] };
  const h = harness(stored);
  h.setRam(progress({ badges: [1], dexCaught: [4, 16] }));
  await h.ticks(2);
  assert.deepEqual(h.published, ["badge:1", "dex:caught:16"]);
});

test("détection : retour en arrière ignoré, puis nouvelle référence s'il dure", async () => {
  const h = harness();
  h.setRam(progress({ badges: [1, 2] }));
  await h.ticks(2);
  h.setRam(progress());
  await h.ticks(5);
  assert.deepEqual(h.detector.getKnownState().badges, [1, 2]);
  await h.ticks(REGRESSION_LIMIT);
  assert.deepEqual(h.detector.getKnownState().badges, []);
  assert.deepEqual(h.published, []);
});
