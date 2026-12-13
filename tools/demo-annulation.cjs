// Démo sans effet pour essayer l'annulation d'un Déploiement depuis le Hub :
// ni réseau, ni écriture, seulement une ligne toutes les 5 secondes pendant 60 secondes.
const STEP = 5;
const TOTAL = 60;

async function run({ wait = ms => new Promise(resolve => setTimeout(resolve, ms)), print = console.log } = {}) {
  for (let elapsed = STEP; elapsed <= TOTAL; elapsed += STEP) {
    await wait(STEP * 1000);
    print(`Démo d'annulation, sans effet : ${elapsed} s / ${TOTAL} s`);
  }
}

if (require.main === module) run();
module.exports = { run };
