// Relance mGBA quand l'émulation reste figée.
//
// Signe : le titre de la fenêtre n'affiche plus de FPS. Changer la cible FPS
// a réveillé le jeu le 02/12/2026, sans rien perdre de la partie. Une pause
// volontaire a le même signe, mais cette manœuvre ne devrait pas la lever.
// Jamais de redémarrage ici : il ferait perdre ce qui n'est pas sauvegardé.

const CHECK_MS = 5000;
const FROZEN_MS = 10000;
const QUICK_TRIES = 3;
const QUICK_RETRY_MS = 30000;
const SLOW_RETRY_MS = 5 * 60000;

function createWatchdog({ readState, unfreeze, now = Date.now, log = console }) {
  let frozenSince = null;
  let tries = 0;
  let nextTryAt = 0;
  let lastSpeed = 2; // vitesse de la partie tant qu'aucune autre n'a été vue
  let timer = null;

  async function check() {
    let state;
    try {
      state = await readState();
    } catch {
      frozenSince = null; // fenêtre absente ou redémarrage : rien à conclure
      return;
    }
    if (state.busy) {
      frozenSince = null;
      return;
    }
    if (state.running) {
      if (tries) log.log("[Pokémon] Jeu de nouveau en marche.");
      if (state.speed) lastSpeed = state.speed;
      frozenSince = null;
      tries = 0;
      nextTryAt = 0;
      return;
    }
    if (frozenSince === null) frozenSince = now();
    if (now() - frozenSince < FROZEN_MS || now() < nextTryAt) return;

    tries += 1;
    log.warn(`[Pokémon] Jeu figé, essai de déblocage n°${tries}.`);
    try {
      const ok = await unfreeze(lastSpeed);
      log.warn(ok ? "[Pokémon] Jeu débloqué." : "[Pokémon] Toujours figé : pause volontaire ou vrai plantage.");
    } catch (error) {
      log.warn(`[Pokémon] Déblocage impossible : ${error.message}`);
    }
    nextTryAt = now() + (tries < QUICK_TRIES ? QUICK_RETRY_MS : SLOW_RETRY_MS);
  }

  function schedule() {
    timer = setTimeout(async () => {
      await check();
      if (timer) schedule();
    }, CHECK_MS);
    timer.unref();
  }

  return {
    check,
    start() {
      if (!timer) schedule();
    },
    stop() {
      clearTimeout(timer);
      timer = null;
    },
  };
}

module.exports = { createWatchdog };
