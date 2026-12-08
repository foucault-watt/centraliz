const test = require("node:test");
const assert = require("node:assert/strict");
const { createWatchdog } = require("./pokemonWatchdog");

function setup() {
  const env = { time: 0, state: { running: true, speed: 2 }, calls: [], result: true };
  env.dog = createWatchdog({
    readState: async () => {
      if (env.state instanceof Error) throw env.state;
      return env.state;
    },
    unfreeze: async (speed) => {
      env.calls.push(speed);
      if (env.result instanceof Error) throw env.result;
      return env.result;
    },
    now: () => env.time,
    log: { log() {}, warn() {} },
  });
  env.run = async (ms) => {
    for (let t = 0; t < ms; t += 5000) {
      await env.dog.check();
      env.time += 5000;
    }
  };
  return env;
}

test("ne touche à rien quand le jeu tourne", async () => {
  const env = setup();
  await env.run(120000);
  assert.deepEqual(env.calls, []);
});

test("débloque après 10 s et remet la dernière vitesse vue", async () => {
  const env = setup();
  env.state = { running: true, speed: 1.5 };
  await env.run(5000);
  env.state = { running: false };
  await env.run(10000);
  assert.deepEqual(env.calls, []);
  await env.run(5000);
  assert.deepEqual(env.calls, [1.5]);
});

test("un arrêt court, un réglage en cours ou une fenêtre absente remettent le compteur à zéro", async () => {
  for (const pause of [{ running: true, speed: 2 }, { busy: true }, new Error("fenêtre absente")]) {
    const env = setup();
    env.state = { running: false };
    await env.run(10000);
    env.state = pause;
    await env.run(5000);
    env.state = { running: false };
    await env.run(10000);
    assert.deepEqual(env.calls, []);
  }
});

test("espace les essais si le jeu reste figé, même en cas d'erreur", async () => {
  for (const result of [false, new Error("occupée")]) {
    const env = setup();
    env.result = result;
    env.state = { running: false };
    await env.run(10 * 60000);
    assert.equal(env.calls.length, 4); // 10 s, 40 s, 70 s, puis toutes les 5 min
  }
});
