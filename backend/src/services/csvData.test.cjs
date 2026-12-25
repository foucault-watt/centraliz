const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const clientPath = require.resolve("../utils/supabaseClient");
const puppeteerPath = require.resolve("../utils/puppeteer");
const query = {
  select() { return query; },
  update() { return query; },
  eq() { return query; },
  async single() { return { data: { notes_count: 0 }, error: null }; },
  then(resolve) { return Promise.resolve({ error: null }).then(resolve); },
};
require.cache[clientPath] = { exports: { from: () => query } };
let produced;
require.cache[puppeteerPath] = { exports: { downloadCSV: async () => produced } };
const zimbra = require("./zimbraService");
const csv = require("./csvService");

const call = (handler, req) => new Promise((resolve) => {
  const res = {
    statusCode: 200,
    set() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; resolve(this); return this; },
    send(body) { this.body = body; resolve(this); return this; },
  };
  handler(req, res);
});

test("a session can only read the CSV files produced for it", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "centraliz-notes-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  t.mock.method(zimbra, "getEntUsername", async () => null);
  t.mock.method(zimbra, "linkEntUsername", async () => {});
  const file = (name) => {
    const target = path.join(directory, name);
    fs.writeFileSync(target, name);
    return target;
  };
  const session = (userName) => ({ user: { userName } });
  const alice = session("alice");
  const bob = session("bob");
  const download = async (current) => {
    const res = await call(csv.downloadCSV, {
      session: current, body: { ent_username: "ent", password: "typed" },
    });
    assert.equal(res.body.success, true);
    return res.body.filePath;
  };
  const read = (current, target) =>
    call(csv.getCSVData, { session: current, query: { path: target } });

  produced = file("alice.csv");
  const alicePath = await download(alice);
  produced = file("bob.csv");
  const bobPath = await download(bob);

  assert.equal((await read(alice, alicePath)).body, "alice.csv");
  assert.equal((await read(bob, bobPath)).body, "bob.csv");
  for (const target of [bobPath, file("other.csv"), __filename, [alicePath]]) {
    const res = await read(alice, target);
    assert.equal(res.statusCode, 403);
  }
  assert.equal((await read(session("carol"), alicePath)).statusCode, 403);
  // The same session cookie reused by another account keeps no access.
  alice.user = { userName: "carol" };
  assert.equal((await read(alice, alicePath)).statusCode, 403);
});
