const { test } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");

const clientPath = require.resolve("../utils/supabaseClient");
let storedLink;
const query = {
  select() { return query; },
  eq() { return query; },
  async single() { return { data: { ical_link: storedLink }, error: null }; },
};
require.cache[clientPath] = { exports: { from: () => query } };
const hp = require("./hpService");

const calendar = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VEVENT\nEND:VCALENDAR";
const host = "https://planning.centralelille.fr";

const setup = (t, answers = []) => {
  t.mock.method(console, "error", () => {});
  return t.mock.method(axios, "get", async () =>
    answers.shift() || { status: 200, headers: {}, data: calendar });
};

const refused = [
  "http://127.0.0.1:3001/api/users",
  "https://localhost/a.ics",
  "https://169.254.169.254/latest",
  "https://[::1]/a.ics",
  "https://example.com/a.ics",
  "https://planning.centralelille.fr.example.com/a.ics",
  "https://planning.centralelille.fr@example.com/a.ics",
  "https://user:pw@planning.centralelille.fr/a.ics",
  "https://planning.centralelille.fr:8443/a.ics",
  "file:///etc/passwd",
  "not a link",
];

test("only the school calendar host is fetched", async (t) => {
  const get = setup(t);
  for (const link of refused) {
    assert.deepEqual(await hp.validateIcal(link), { isValid: false }, link);
    await assert.rejects(hp.fetchExternalCalendar(link), link);
    await assert.rejects(hp.saveUser("alice", link), link);
    storedLink = link;
    await assert.rejects(hp.fetchHpData("alice"), link);
  }
  assert.equal(get.mock.callCount(), 0);
});

test("school calendar links are fetched over https without automatic redirects", async (t) => {
  const get = setup(t);
  for (const link of [`${host}/a.ics?x=1`, "http://planning.centralelille.fr/a.ics?x=1"]) {
    storedLink = link;
    assert.equal(await hp.fetchHpData("alice"), calendar);
    assert.equal(await hp.fetchExternalCalendar(link), calendar);
    assert.deepEqual(await hp.validateIcal(link), { isValid: true });
  }
  for (const { arguments: [url, options] } of get.mock.calls) {
    assert.equal(url, `${host}/a.ics?x=1`);
    assert.equal(options.maxRedirects, 0);
  }
});

test("each redirect is checked before it is followed", async (t) => {
  const redirect = (location) => ({ status: 302, headers: { location }, data: "" });
  const get = setup(t, [redirect("/b.ics")]);
  assert.equal(await hp.fetchExternalCalendar(`${host}/a.ics`), calendar);
  assert.equal(get.mock.calls[1].arguments[0], `${host}/b.ics`);
  t.mock.restoreAll();

  const blocked = setup(t, [redirect("https://127.0.0.1/secret")]);
  await assert.rejects(hp.fetchExternalCalendar(`${host}/a.ics`));
  assert.equal(blocked.mock.callCount(), 1);
  t.mock.restoreAll();

  const looping = setup(t, Array.from({ length: 10 }, () => redirect("/a.ics")));
  await assert.rejects(hp.fetchExternalCalendar(`${host}/a.ics`));
  assert.equal(looping.mock.callCount(), 4);
});
