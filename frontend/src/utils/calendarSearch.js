// La recherche de l'emploi du temps : salles, profs et étudiants dans une seule
// liste, triée pour qu'on trouve vite (début du nom d'abord), sans accents ni
// casse. Fonctions pures, testées à part de l'écran.

export const KINDS = ["rooms", "professors", "students"];

export const KIND_LABELS = {
  rooms: { one: "Salle", many: "Salles" },
  professors: { one: "Prof", many: "Profs" },
  students: { one: "Étudiant", many: "Étudiants" },
};

export function normalize(text = "") {
  return String(text)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

// Une entrée commune aux trois sources. `key` sert à sélectionner l'emploi du
// temps exactement comme avant : userName pour un étudiant, le nom pour un prof
// ou une salle.
export function buildEntries({ users = [], professors = [], rooms = [] }) {
  return [
    ...rooms
      .filter((room) => room?.salle)
      .map((room) => ({ kind: "rooms", key: room.salle, label: room.salle, detail: "Salle" })),
    ...professors
      .filter((prof) => prof?.prof)
      .map((prof) => ({ kind: "professors", key: prof.prof, label: prof.prof, detail: "Professeur" })),
    ...users
      .filter((user) => user?.userName)
      .map((user) => ({
        kind: "students",
        key: user.userName,
        label: user.displayName || user.userName,
        detail: user.group || "Étudiant",
        extra: user.group || "",
      })),
  ];
}

// 0 : le nom commence par la recherche ; 1 : un mot du nom commence par elle ;
// 2 : elle est dans le nom ; 3 : dans le détail (groupe) ; null : absente.
export function rank(entry, query) {
  const wanted = normalize(query);
  if (!wanted) return 0;
  const label = normalize(entry.label);
  if (label.startsWith(wanted)) return 0;
  if (label.split(/[\s\-_/.]+/).some((word) => word.startsWith(wanted))) return 1;
  if (label.includes(wanted)) return 2;
  if (entry.extra && normalize(entry.extra).includes(wanted)) return 3;
  return null;
}

// Les résultats, par type, chacun trié. Sans recherche, tout le type est rendu
// dans l'ordre alphabétique (on peut parcourir les salles comme avant).
export function search(entries, query, kind = "all") {
  const groups = Object.fromEntries(KINDS.map((name) => [name, []]));
  for (const entry of entries) {
    if (kind !== "all" && entry.kind !== kind) continue;
    const score = rank(entry, query);
    if (score !== null) groups[entry.kind].push({ entry, score });
  }
  for (const name of KINDS) {
    groups[name] = groups[name]
      .sort((a, b) => a.score - b.score || a.entry.label.localeCompare(b.entry.label, "fr", { numeric: true }))
      .map(({ entry }) => entry);
  }
  return groups;
}

// Le passage du nom qui correspond, pour le mettre en gras : [avant, trouvé, après].
export function highlight(label, query) {
  const wanted = normalize(query);
  if (!wanted) return [label, "", ""];
  // Sans accents, chaque caractère garde sa place dans ces noms (é → e).
  const plain = String(label)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  const at = plain.length === label.length ? plain.indexOf(wanted) : -1;
  if (at < 0) return [label, "", ""];
  return [label.slice(0, at), label.slice(at, at + wanted.length), label.slice(at + wanted.length)];
}

const RECENT_KEY = "centraliz.edt.recherches";

export function readRecents(storage = globalThis.localStorage) {
  try {
    const found = JSON.parse(storage?.getItem(RECENT_KEY) || "[]");
    return Array.isArray(found)
      ? found.filter((item) => KINDS.includes(item?.kind) && typeof item.key === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

export function rememberRecent(entry, storage = globalThis.localStorage) {
  const kept = readRecents(storage).filter((item) => !(item.kind === entry.kind && item.key === entry.key));
  const next = [{ kind: entry.kind, key: entry.key }, ...kept].slice(0, 5);
  try {
    storage?.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Stockage plein ou interdit : les récents ne sont qu'un raccourci.
  }
  return next;
}
