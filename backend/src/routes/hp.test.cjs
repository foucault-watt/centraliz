const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

delete process.env.DEV_AUTH_BYPASS;
const stub = (request, exports) => {
  require.cache[require.resolve(request)] = { exports };
};
const calls = [];
stub("../utils/supabaseClient", {
  from: () => {
    const query = {
      select() { return query; },
      eq(column, value) { query.username = value; return query; },
      async single() { return { data: { is_admin: query.username === "root" }, error: null }; },
    };
    return query;
  },
});
const hpService = require("../services/hpService");
const evaService = require("../services/evaService");
const record = (name, result) => async (...args) => { calls.push([name, ...args]); return result; };
Object.assign(hpService, {
  saveUser: record("saveUser", { success: true }),
  getAllUsers: record("getAllUsers", []),
  fetchHpData: record("fetchHpData", "calendar"),
  validateIcal: record("validateIcal", { isValid: true }),
  fetchExternalCalendar: record("fetchExternalCalendar", "calendar"),
});
evaService.generateExcelReport = async () => {
  calls.push(["export"]);
  return { xlsx: { write: async (res) => res.end("report") } };
};

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json(), (req, res, next) => {
    const userName = req.headers["x-test-user"];
    req.session = userName ? { user: { userName } } : {};
    next();
  });
  app.use("/api", require("./hp"));
  app.use("/api/eva", require("./eva"));
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const request = (path, { user, body } = {}) => fetch(`${base}${path}`, {
  method: body ? "POST" : "GET",
  headers: { "content-type": "application/json", ...(user && { "x-test-user": user }) },
  body: body && JSON.stringify(body),
});

const link = "https://planning.centralelille.fr/a.ics";
const routes = [
  ["/api/save-user", { userId: "bob", icalLink: link }],
  ["/api/users"],
  ["/api/hp-data?userId=bob"],
  ["/api/validate-ical", { icalLink: link }],
  [`/api/external-calendar?icalLink=${encodeURIComponent(link)}`],
  ["/api/eva/export"],
];

test("account and calendar routes require a session", async () => {
  calls.length = 0;
  for (const [path, body] of routes) {
    assert.equal((await request(path, { body })).status, 401, path);
  }
  assert.deepEqual(calls, []);
});

test("save-user only writes the session account", async () => {
  calls.length = 0;
  const response = await request("/api/save-user", {
    user: "alice", body: { userId: "bob", icalLink: link },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [["saveUser", "alice", link]]);
});

test("a logged-in user can still look up another timetable", async () => {
  calls.length = 0;
  assert.equal((await request("/api/users", { user: "alice" })).status, 200);
  const response = await request("/api/hp-data?userId=bob", { user: "alice" });
  assert.equal(await response.text(), "calendar");
  assert.deepEqual(calls.at(-1), ["fetchHpData", "bob"]);
});

test("the evaluation export is reserved to administrators", async () => {
  calls.length = 0;
  assert.equal((await request("/api/eva/export", { user: "alice" })).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await request("/api/eva/export", { user: "root" })).status, 200);
});
