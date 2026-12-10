// Statistiques de la console admin à partir des lignes « pokemon_session »
// (une par session de jeu et par appareil, voir pokemonSessions).

const { parisPeriodKey, shiftDayKey, parisDayStart } = require("../utils/parisTime");
const { BUTTONS, VIDEO_KINDS, LATENCY_BUCKETS, percentileFromHistogram } = require("./pokemonSessions");

const num = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

const round = (value, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round((Number.isFinite(value) ? value : 0) * factor) / factor;
};

const minutes = (seconds) => round(seconds / 60, 1);

const share = (part, total) => (total ? round((part / total) * 100, 0) : 0);

function periodStart(days, now) {
  return new Date(parisDayStart(shiftDayKey(parisPeriodKey(now), 1 - days)));
}

function emptyDays(days, now) {
  const today = parisPeriodKey(now);
  const byDay = new Map();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = shiftDayKey(today, -i);
    byDay.set(day, { day, watchedMs: 0, playedMs: 0, sessions: 0, players: new Set() });
  }
  return byDay;
}

// rows : [{ user_username, created_at, properties }]
function buildPokemonStats(rows = [], { days = 30, now = Date.now() } = {}) {
  const byDay = emptyDays(days, now);
  const players = new Map();
  const buttons = BUTTONS.map(() => 0);
  const rttHist = LATENCY_BUCKETS.map(() => 0);
  const totals = { sessions: 0, watchedS: 0, playedS: 0, inputs: 0, serverBytes: 0, clientBytes: 0, serverFrames: 0 };
  const devices = { mobile: 0, desktop: 0 };
  const deviceWatchedS = { mobile: 0, desktop: 0 };
  const modes = { sse: 0, polling: 0, mixed: 0 };
  const videoEvents = Object.fromEntries(VIDEO_KINDS.map((kind) => [kind, { count: 0, bytes: 0 }]));
  let videoSessions = 0;
  let deltaSavedBytes = 0;
  let sseS = 0;
  let rttSum = 0;
  let rttCount = 0;
  let delaySum = 0;
  let delaySessions = 0;
  let fpsSum = 0;
  let fpsWeight = 0;
  let technicalWatchedS = 0;

  for (const row of rows) {
    const p = row.properties || {};
    const inputs = num(p.inputs);
    const startedAt = p.started_at || row.created_at;
    const endedAt = p.ended_at || row.created_at;
    const sessionWatchedS = num(p.watched_s);
    const daily = p.v >= 2 && Array.isArray(p.daily) && p.daily.length
      ? p.daily
      : [[parisPeriodKey(startedAt), sessionWatchedS * 1000, num(p.played_s) * 1000]];
    let watchedMs = 0;
    let playedMs = 0;
    let inPeriod = false;
    for (const entry of daily) {
      if (!Array.isArray(entry)) continue;
      const [key, dayWatchedMs, dayPlayedMs] = entry;
      const day = byDay.get(key);
      if (!day) continue;
      inPeriod = true;
      const watched = num(dayWatchedMs);
      const played = num(dayPlayedMs);
      watchedMs += watched;
      playedMs += played;
      day.watchedMs += watched;
      day.playedMs += played;
      day.sessions += 1;
      if (row.user_username) day.players.add(row.user_username);
    }
    if (!inPeriod) continue;
    const watchedS = watchedMs / 1000;
    const playedS = playedMs / 1000;
    technicalWatchedS += sessionWatchedS;

    totals.sessions += 1;
    totals.watchedS += watchedS;
    totals.playedS += playedS;
    totals.inputs += inputs;
    totals.serverBytes += num(p.server_bytes);
    totals.clientBytes += num(p.client_bytes);
    totals.serverFrames += num(p.server_frames);

    if (p.v >= 3 && Array.isArray(p.video) && p.video.length) {
      videoSessions += 1;
      for (const entry of p.video) {
        if (!Array.isArray(entry)) continue;
        const [kind, count, bytes, saved] = entry;
        if (!Object.hasOwn(videoEvents, kind)) continue;
        videoEvents[kind].count += num(count);
        videoEvents[kind].bytes += num(bytes);
        if (kind === "delta") deltaSavedBytes += num(saved);
      }
    }

    const device = p.device === "mobile" ? "mobile" : "desktop";
    devices[device] += 1;
    deviceWatchedS[device] += watchedS;
    if (modes[p.mode] !== undefined) modes[p.mode] += 1;
    sseS += Math.min(num(p.sse_s), sessionWatchedS);

    if (Array.isArray(p.buttons)) BUTTONS.forEach((_, i) => { buttons[i] += num(p.buttons[i]); });
    if (Array.isArray(p.rtt_hist)) {
      let count = 0;
      LATENCY_BUCKETS.forEach((_, i) => {
        const value = num(p.rtt_hist[i]);
        rttHist[i] += value;
        count += value;
      });
      if (count && p.rtt_avg_ms != null) {
        rttSum += num(p.rtt_avg_ms) * count;
        rttCount += count;
      }
    }
    if (p.delay_avg_ms != null) {
      delaySum += num(p.delay_avg_ms);
      delaySessions += 1;
    }
    if (sessionWatchedS) {
      if (p.v >= 3 && num(p.client_frames)) {
        fpsSum += num(p.client_frames);
        fpsWeight += sessionWatchedS;
      } else if (p.fps != null) {
        fpsSum += num(p.fps) * sessionWatchedS;
        fpsWeight += sessionWatchedS;
      }
    }

    if (row.user_username) {
      let player = players.get(row.user_username);
      if (!player) {
        player = { username: row.user_username, sessions: 0, watchedS: 0, playedS: 0, inputs: 0, lastSeenAt: null, devices: new Set() };
        players.set(row.user_username, player);
      }
      player.sessions += 1;
      player.watchedS += watchedS;
      player.playedS += playedS;
      player.inputs += inputs;
      player.devices.add(device);
      if (!player.lastSeenAt || String(endedAt) > player.lastSeenAt) player.lastSeenAt = String(endedAt);
    }
  }

  const playerList = [...players.values()]
    .map((player) => ({
      username: player.username,
      sessions: player.sessions,
      watchedMinutes: minutes(player.watchedS),
      playedMinutes: minutes(player.playedS),
      inputs: player.inputs,
      lastSeenAt: player.lastSeenAt,
      devices: [...player.devices].sort(),
    }))
    .sort((a, b) => b.watchedMinutes - a.watchedMinutes || b.inputs - a.inputs || a.username.localeCompare(b.username));

  return {
    days,
    totals: {
      players: players.size,
      activePlayers: playerList.filter((player) => player.inputs > 0).length,
      sessions: totals.sessions,
      watchedMinutes: minutes(totals.watchedS),
      playedMinutes: minutes(totals.playedS),
      inputs: totals.inputs,
      avgSessionMinutes: totals.sessions ? minutes(totals.watchedS / totals.sessions) : 0,
    },
    daily: [...byDay.values()].map((day) => ({
      day: day.day,
      watchedMinutes: minutes(day.watchedMs / 1000),
      playedMinutes: minutes(day.playedMs / 1000),
      sessions: day.sessions,
      players: day.players.size,
    })),
    players: playerList,
    technical: {
      serverBytes: totals.serverBytes,
      clientBytes: totals.clientBytes,
      serverFrames: totals.serverFrames,
      video: { sessions: videoSessions, events: videoEvents, deltaSavedBytes },
      bytesPerSession: totals.sessions ? Math.round(totals.serverBytes / totals.sessions) : 0,
      bytesPerMinute: technicalWatchedS ? Math.round(totals.serverBytes / (technicalWatchedS / 60)) : 0,
      rttAvgMs: rttCount ? Math.round(rttSum / rttCount) : null,
      rttP95Ms: percentileFromHistogram(rttHist),
      rttSamples: rttHist.reduce((sum, count) => sum + count, 0),
      rttHistogram: LATENCY_BUCKETS.map((limit, i) => ({
        label: Number.isFinite(limit) ? `≤ ${limit} ms` : `> ${LATENCY_BUCKETS[i - 1]} ms`,
        count: rttHist[i],
      })),
      delayAvgMs: delaySessions ? Math.round(delaySum / delaySessions) : null,
      fpsAvg: fpsWeight ? round(fpsSum / fpsWeight, 1) : null,
      sseTimeShare: share(sseS, technicalWatchedS),
      modes,
      devices,
      deviceWatchedMinutes: { mobile: minutes(deviceWatchedS.mobile), desktop: minutes(deviceWatchedS.desktop) },
      buttons: BUTTONS.map((button, i) => ({ button, count: buttons[i], share: share(buttons[i], totals.inputs) })),
    },
  };
}

module.exports = { buildPokemonStats, periodStart };
