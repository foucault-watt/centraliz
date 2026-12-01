// Comparaison de deux états de la partie (voir pokemonMemory.readGameState)
// et texte des événements à publier dans le fil d'activité. Logique pure.
//
// Chaque événement porte une clé de déduplication stable : le rejouer (après
// un redémarrage, par exemple) ne crée pas de doublon dans le fil.

// Noms français, par numéro du Pokédex national (= numéro d'espèce jusqu'à 251).
const NAMES = [
  "Bulbizarre", "Herbizarre", "Florizarre", "Salamèche", "Reptincel", "Dracaufeu", "Carapuce", "Carabaffe",
  "Tortank", "Chenipan", "Chrysacier", "Papilusion", "Aspicot", "Coconfort", "Dardargnan", "Roucool",
  "Roucoups", "Roucarnage", "Rattata", "Rattatac", "Piafabec", "Rapasdepic", "Abo", "Arbok", "Pikachu",
  "Raichu", "Sabelette", "Sablaireau", "Nidoran♀", "Nidorina", "Nidoqueen", "Nidoran♂", "Nidorino",
  "Nidoking", "Mélofée", "Mélodelfe", "Goupix", "Feunard", "Rondoudou", "Grodoudou", "Nosferapti",
  "Nosferalto", "Mystherbe", "Ortide", "Rafflesia", "Paras", "Parasect", "Mimitoss", "Aéromite",
  "Taupiqueur", "Triopikeur", "Miaouss", "Persian", "Psykokwak", "Akwakwak", "Férosinge", "Colossinge",
  "Caninos", "Arcanin", "Ptitard", "Têtarte", "Tartard", "Abra", "Kadabra", "Alakazam", "Machoc",
  "Machopeur", "Mackogneur", "Chétiflor", "Boustiflor", "Empiflor", "Tentacool", "Tentacruel",
  "Racaillou", "Gravalanch", "Grolem", "Ponyta", "Galopa", "Ramoloss", "Flagadoss", "Magnéti",
  "Magnéton", "Canarticho", "Doduo", "Dodrio", "Otaria", "Lamantine", "Tadmorv", "Grotadmorv",
  "Kokiyas", "Crustabri", "Fantominus", "Spectrum", "Ectoplasma", "Onix", "Soporifik", "Hypnomade",
  "Krabby", "Krabboss", "Voltorbe", "Électrode", "Noeunoeuf", "Noadkoko", "Osselait", "Ossatueur",
  "Kicklee", "Tygnon", "Excelangue", "Smogo", "Smogogo", "Rhinocorne", "Rhinoféros", "Leveinard",
  "Saquedeneu", "Kangourex", "Hypotrempe", "Hypocéan", "Poissirène", "Poissoroy", "Stari", "Staross",
  "M. Mime", "Insécateur", "Lippoutou", "Élektek", "Magmar", "Scarabrute", "Tauros", "Magicarpe",
  "Léviator", "Lokhlass", "Métamorph", "Évoli", "Aquali", "Voltali", "Pyroli", "Porygon", "Amonita",
  "Amonistar", "Kabuto", "Kabutops", "Ptéra", "Ronflex", "Artikodin", "Électhor", "Sulfura",
  "Minidraco", "Draco", "Dracolosse", "Mewtwo", "Mew",
];

const BADGES = [
  { name: "Badge Roche", leader: "Pierre", city: "d'Argenta" },
  { name: "Badge Cascade", leader: "Ondine", city: "d'Azuria" },
  { name: "Badge Foudre", leader: "Major Bob", city: "de Carmin sur Mer" },
  { name: "Badge Prisme", leader: "Erika", city: "de Céladopole" },
  { name: "Badge Âme", leader: "Koga", city: "de Parmanie" },
  { name: "Badge Marais", leader: "Morgane", city: "de Safrania" },
  { name: "Badge Volcan", leader: "Auguste", city: "de Cramois'Île" },
  { name: "Badge Terre", leader: "Giovanni", city: "de Jadielle" },
];

const STORY = [
  { key: "pokemon", text: "La partie commence : premier Pokémon reçu au labo du Professeur Chen !" },
  { key: "pokedex", text: "Le Pokédex est entre nos mains. À nous de le remplir !" },
  { key: "hallOfFame", text: "Le Conseil 4 est vaincu : l'équipe entre au Panthéon !" },
  { key: "nationalDex", text: "Le Pokédex national est débloqué." },
];

const DEX_MILESTONES = [10, 25, 50, 75, 100, 125, 150, 151];

const dexNumber = (n) => String(n).padStart(3, "0");
const dexName = (n) => NAMES[n - 1] || `Pokémon n° ${dexNumber(n)}`;
// Espèces 1 à 251 : même numéro que le Pokédex national.
const speciesName = (species) => (species <= 251 ? dexName(species) : `Pokémon (espèce ${species})`);

// Une lecture plus « en retard » que l'état connu (badge perdu, Pokémon retiré
// du Pokédex) est impossible en jeu : c'est une lecture incohérente ou une
// autre partie. On ne l'accepte pas.
function isRegression(previous, next) {
  if (!previous) return false;
  if (next.badges.length < previous.badges.length) return true;
  if (next.dexCaught.length < previous.dexCaught.length) return true;
  return Object.keys(previous.story).some((key) => previous.story[key] && !next.story[key]);
}

function diffGameStates(previous, next) {
  if (!previous || !next) return [];
  const events = [];

  for (const { key, text } of STORY) {
    if (next.story[key] && !previous.story[key]) {
      events.push({ type: "story", text, dedupeKey: `story:${key}`, payload: { story: key } });
    }
  }

  const knownBadges = new Set(previous.badges);
  for (const badge of next.badges) {
    if (knownBadges.has(badge)) continue;
    const info = BADGES[badge - 1];
    events.push({
      type: "badge",
      text: `${info.name} obtenu ! Victoire contre ${info.leader} à l'arène ${info.city} (${next.badges.length}/8).`,
      dedupeKey: `badge:${badge}`,
      payload: { badge, total: next.badges.length },
    });
  }

  const knownDex = new Set(previous.dexCaught);
  for (const n of next.dexCaught) {
    if (knownDex.has(n)) continue;
    events.push({
      type: "capture",
      text: `Nouveau Pokémon au Pokédex : ${dexName(n)} (n° ${dexNumber(n)}).`,
      dedupeKey: `dex:caught:${n}`,
      payload: { dex: n, name: dexName(n) },
    });
  }
  for (const milestone of DEX_MILESTONES) {
    if (previous.dexCaught.length < milestone && next.dexCaught.length >= milestone) {
      events.push({
        type: "pokedex",
        text: `Cap des ${milestone} Pokémon capturés au Pokédex !`,
        dedupeKey: `dex:milestone:${milestone}`,
        payload: { milestone },
      });
    }
  }

  // Évolution : même Pokémon (même personnalité), espèce différente.
  const before = new Map(previous.party.map((mon) => [mon.personality, mon]));
  for (const mon of next.party) {
    const old = before.get(mon.personality);
    if (!old || old.species === mon.species) continue;
    if (old.isEgg && !mon.isEgg) {
      events.push({
        type: "hatch",
        text: `Un Œuf a éclos : c'est un ${speciesName(mon.species)} !`,
        dedupeKey: `hatch:${mon.personality.toString(16)}`,
        payload: { species: mon.species },
      });
    } else if (!old.isEgg && !mon.isEgg) {
      events.push({
        type: "evolution",
        text: `${speciesName(old.species)} évolue en ${speciesName(mon.species)} !`,
        dedupeKey: `evolution:${mon.personality.toString(16)}:${mon.species}`,
        payload: { from: old.species, to: mon.species, level: mon.level },
      });
    }
  }

  return events;
}

// Ce qui peut produire un événement. Niveau, carte et temps de jeu changent
// sans arrêt et n'en font pas partie.
const signature = (state) =>
  JSON.stringify([
    state.badges,
    state.story,
    state.dexCaught,
    state.party.map((mon) => [mon.personality, mon.species, mon.isEgg]),
  ]);

// Deux lectures identiques à la suite : l'état est stable, on peut s'y fier.
const sameState = (a, b) => Boolean(a && b) && signature(a) === signature(b);

module.exports = { BADGES, DEX_MILESTONES, dexName, speciesName, isRegression, diffGameStates, sameState, signature };
