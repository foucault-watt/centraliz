// Détection des événements de la partie Pokémon (badges, captures,
// évolutions...) par lecture de la RAM de l'émulateur, puis publication dans
// le fil d'activité.
//
// Principe : toutes les ~2 s, on lit un état (pokemonMemory). Un état n'est
// retenu que s'il est lu deux fois de suite à l'identique ; il est alors
// comparé au dernier état connu (pokemonGameEvents) et les différences sont
// publiées. Le dernier état connu est sauvegardé : après un redémarrage, ce qui
// s'est passé pendant la coupure est publié au retour, sans doublon grâce aux
// clés de déduplication.

const { readGameState } = require("./pokemonMemory");
const { diffGameStates, isRegression, sameState, signature } = require("./pokemonGameEvents");

const INTERVAL_MS = 2000;
const ERROR_BACKOFF_MS = 15000;
// Un retour en arrière confirmé aussi longtemps (~1 min) est une nouvelle
// partie : on repart de cet état, sans rien publier.
const REGRESSION_LIMIT = 30;

// Dernier état connu, dans Supabase (table pokemon_game_state, une ligne).
// Sans la table, l'état reste en mémoire : seuls les événements survenus
// pendant une coupure du backend sont perdus.
function createSupabaseStateStore(log = console) {
  const supabase = require("../utils/supabaseClient");
  let memory = null;
  let disabled = false;
  // Table absente : on passe en mémoire. Autre erreur (réseau...) : on la
  // remonte, le tour sera retenté.
  const fallback = (error) => {
    if (!["42P01", "PGRST205"].includes(error.code)) throw new Error(error.message || "Erreur base de données");
    if (!disabled) log.warn(`[Pokémon] Table pokemon_game_state absente : état de la partie gardé en mémoire.`);
    disabled = true;
  };
  return {
    async load() {
      if (disabled) return memory;
      const { data, error } = await supabase.from("pokemon_game_state").select("state").eq("id", 1).maybeSingle();
      if (error) {
        fallback(error);
        return memory;
      }
      return data ? data.state : null;
    },
    async save(state) {
      memory = state;
      if (disabled) return;
      const { error } = await supabase
        .from("pokemon_game_state")
        .upsert({ id: 1, state, updated_at: new Date().toISOString() });
      if (error) fallback(error);
    },
  };
}

function createDetector({ readRange, recordEvent, store, log = console }) {
  let known = null;
  let loaded = false;
  let candidate = null;
  let regressions = 0;
  let lastReason = "";

  async function publish(events) {
    for (const event of events) {
      const item = await recordEvent(event);
      if (item) log.log(`[Pokémon] Événement : ${event.text}`);
    }
  }

  async function accept(state) {
    if (!known) {
      known = state;
      await store.save(state);
      log.log("[Pokémon] État de référence de la partie enregistré.");
      return [];
    }
    if (isRegression(known, state)) {
      regressions += 1;
      if (regressions < REGRESSION_LIMIT) return [];
      log.warn("[Pokémon] La partie est revenue en arrière durablement : nouvel état de référence.");
      regressions = 0;
      known = state;
      await store.save(state);
      return [];
    }
    regressions = 0;
    const events = diffGameStates(known, state);
    // Si une publication échoue, `known` ne bouge pas : on retentera au
    // tour suivant, sans doublon grâce aux clés de déduplication.
    await publish(events);
    const changed = signature(known) !== signature(state);
    known = state;
    if (changed) await store.save(state);
    return events;
  }

  // Un tour de détection. Renvoie les événements publiés.
  async function tick() {
    if (!loaded) {
      known = await store.load();
      loaded = true;
    }
    const result = await readGameState(readRange);
    if (!result.ok) {
      candidate = null;
      if (result.reason !== lastReason) log.log(`[Pokémon] Lecture ignorée : ${result.reason}`);
      lastReason = result.reason;
      return [];
    }
    lastReason = "";
    if (!sameState(candidate, result.state)) {
      candidate = result.state;
      return [];
    }
    return accept(result.state);
  }

  return { tick, getKnownState: () => known };
}

let timer = null;
let running = false;

// Boucle de production : un tour à la fois, jamais deux lectures en parallèle.
function start({ intervalMs = INTERVAL_MS, log = console } = {}) {
  if (running) return;
  running = true;
  const mgbaClient = require("./mgbaClient");
  const { recordEvent } = require("./pokemonActivityService");
  const detector = createDetector({
    readRange: mgbaClient.readRange,
    recordEvent,
    store: createSupabaseStateStore(log),
    log,
  });
  let failing = false;
  const loop = async () => {
    let delay = intervalMs;
    try {
      await detector.tick();
      if (failing) log.log("[Pokémon] Lecture de la mémoire rétablie.");
      failing = false;
    } catch (error) {
      if (!failing) log.warn(`[Pokémon] Détection en pause : ${error.details || error.message}`);
      failing = true;
      delay = ERROR_BACKOFF_MS;
    }
    if (running) timer = setTimeout(loop, delay);
  };
  timer = setTimeout(loop, intervalMs);
  log.log("[Pokémon] Détection des événements de la partie démarrée.");
}

function stop() {
  running = false;
  clearTimeout(timer);
}

module.exports = { createDetector, createSupabaseStateStore, start, stop, REGRESSION_LIMIT };
