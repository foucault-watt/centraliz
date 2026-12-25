const { test } = require("node:test");
const assert = require("node:assert/strict");

// No network and no database: the Supabase client and the browser are replaced.
const clientPath = require.resolve("../utils/supabaseClient");
const puppeteerPath = require.resolve("../utils/puppeteer");
let user;
const database = {
  from(table) {
    assert.equal(table, "users");
    const query = {
      select() { return query; },
      update() { return query; },
      eq() { return query; },
      async single() { return { data: user, error: null }; },
      then(resolve) { return Promise.resolve({ error: null }).then(resolve); },
    };
    return query;
  },
};
require.cache[clientPath] = { exports: database };
let launches = [];
require.cache[puppeteerPath] = {
  exports: {
    async downloadCSV(entUsername, password) {
      launches.push([entUsername, password]);
      return `/tmp/centraliz-notes-test/${entUsername}.csv`;
    },
  },
};
const zimbra = require("./zimbraService");
const csv = require("./csvService");
const grades = require("./gradesService");

const response = () => ({
  statusCode: 200,
  set() { return this; },
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const setup = (t, linked) => {
  user = { ent_username: linked, notes_count: 0 };
  launches = [];
  return {
    read: t.mock.method(zimbra, "getStoredPassword", async () => "stored"),
    decrypt: t.mock.method(zimbra, "decryptPassword", () => "saved-password"),
    link: t.mock.method(zimbra, "linkEntUsername", async () => {}),
    store: t.mock.method(zimbra, "storeEncryptedPassword", async () => {}),
  };
};

const download = async (body) => {
  const res = response();
  await csv.downloadCSV(
    { session: { user: { userName: "alice" } }, userKey: "key", body },
    res,
  );
  return res;
};

for (const [label, linked] of [["another", "ent-alice"], ["a not yet linked", null]]) {
  test(`CSV download: no stored password for ${label} ENT account`, async (t) => {
    const mocks = setup(t, linked);
    const res = await download({ ent_username: "ent-bob", rememberMe: true });
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.code, "STORED_PASSWORD_NOT_FOUND");
    assert.equal(res.body.action, "prompt_ent_password");
    assert.equal(mocks.read.mock.callCount(), 0);
    assert.equal(mocks.link.mock.callCount(), 0);
    assert.equal(mocks.store.mock.callCount(), 0);
    assert.deepEqual(launches, []);
  });

  test(`grades refresh: no stored password for ${label} ENT account`, async (t) => {
    const mocks = setup(t, linked);
    await assert.rejects(
      grades.refreshGrades("alice", { ent_username: "ent-bob", userKey: "key" }),
      (error) => error.statusCode === 404 &&
        error.details.code === "STORED_PASSWORD_NOT_FOUND",
    );
    assert.equal(mocks.read.mock.callCount(), 0);
    assert.equal(mocks.link.mock.callCount(), 0);
    assert.deepEqual(launches, []);
  });
}

test("CSV download: the linked account still uses its stored password", async (t) => {
  for (const body of [{}, { ent_username: "ent-alice" }]) {
    const mocks = setup(t, "ent-alice");
    const res = await download(body);
    assert.equal(res.body.success, true);
    assert.deepEqual(mocks.read.mock.calls[0].arguments, ["ent-alice"]);
    assert.deepEqual(launches, [["ent-alice", "saved-password"]]);
    t.mock.restoreAll();
  }
});

test("CSV download: another ENT account works with its password", async (t) => {
  const mocks = setup(t, "ent-alice");
  const res = await download({ ent_username: "ent-bob", password: "typed" });
  assert.equal(res.body.success, true);
  assert.equal(mocks.read.mock.callCount(), 0);
  assert.deepEqual(launches, [["ent-bob", "typed"]]);
});
