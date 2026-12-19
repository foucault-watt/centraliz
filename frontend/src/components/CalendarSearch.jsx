import {
  ArrowLeft,
  Briefcase,
  Check,
  DoorClosed,
  History,
  RotateCw,
  Search,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import LoadingSkeleton from "./LoadingSkeleton";
import { trackProductEvent } from "../utils/analytics";
import {
  KINDS,
  KIND_LABELS,
  buildEntries,
  highlight,
  readRecents,
  rememberRecent,
  search,
} from "../utils/calendarSearch";

// La recherche de l'emploi du temps : un seul champ pour les salles, les profs
// et les étudiants, des filtres en puces plutôt qu'un sous-menu, et le résultat
// choisi superposé au planning. Plein écran au pouce sur mobile, panneau sous le
// champ sur PC.

const ICONS = { rooms: DoorClosed, professors: Briefcase, students: Users };
// Par type quand on cherche partout ; le reste se voit en filtrant.
const PREVIEW = 5;
// Au-delà, on demande d'affiner : la liste des étudiants peut être longue.
const SHOWN = 80;

const FILTERS = [
  { kind: "all", label: "Tout" },
  ...KINDS.map((kind) => ({ kind, label: KIND_LABELS[kind].many })),
];

function KindIcon({ kind, size = 18 }) {
  const Icon = ICONS[kind];
  return (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
      aria-hidden="true"
    >
      <Icon size={size} />
    </span>
  );
}

function Highlighted({ label, query }) {
  const [before, found, after] = highlight(label, query);
  return (
    <>
      {before}
      {found && <strong className="font-semibold text-primary">{found}</strong>}
      {after}
    </>
  );
}

const CalendarSearch = ({
  users,
  professors,
  rooms,
  listsState = "ready",
  onRetryLists,
  selection,
  selectionState = "idle",
  selectionCount = 0,
  onSelect,
  onClear,
  onRetrySelection,
  isMobile,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [active, setActive] = useState(0);
  const [recents, setRecents] = useState(() => readRecents());
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const baseId = useId();
  const listId = `${baseId}-resultats`;

  const entries = useMemo(() => buildEntries({ users, professors, rooms }), [users, professors, rooms]);
  const counts = useMemo(
    () => Object.fromEntries(KINDS.map((name) => [name, entries.filter((entry) => entry.kind === name).length])),
    [entries],
  );
  const groups = useMemo(() => search(entries, query, kind), [entries, query, kind]);
  const browsing = !query.trim() && kind === "all";
  const recentEntries = useMemo(
    () =>
      recents
        .map((item) => entries.find((entry) => entry.kind === item.kind && entry.key === item.key))
        .filter(Boolean),
    [recents, entries],
  );

  // Les sections affichées, et la liste à plat que les flèches parcourent.
  const sections = useMemo(() => {
    if (browsing) return recentEntries.length ? [{ id: "recents", title: "Récents", items: recentEntries }] : [];
    return KINDS.filter((name) => groups[name].length).map((name) => {
      const items = groups[name];
      const limit = kind === "all" ? PREVIEW : SHOWN;
      return { id: name, kind: name, title: KIND_LABELS[name].many, total: items.length, items: items.slice(0, limit) };
    });
  }, [browsing, recentEntries, groups, kind]);
  const flat = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const total = KINDS.reduce((sum, name) => sum + groups[name].length, 0);

  useEffect(() => setActive(0), [query, kind]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    // Sur mobile, la page derrière ne défile pas pendant la recherche.
    const previous = document.body.style.overflow;
    if (isMobile) document.body.style.overflow = "hidden";
    const outside = (event) => {
      if (!isMobile && !panelRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", outside);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = previous;
      document.removeEventListener("mousedown", outside);
    };
  }, [open, isMobile]);

  const openSearch = () => {
    setQuery("");
    setKind("all");
    setRecents(readRecents());
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const choose = (entry) => {
    if (selection && selection.kind === entry.kind && selection.key === entry.key) {
      onClear();
    } else {
      setRecents(rememberRecent(entry));
      onSelect(entry);
    }
    close();
  };

  const pickFilter = (next) => {
    setKind(next);
    if (next !== "all") {
      trackProductEvent("calendar_search_category_opened", "calendars", { category: next });
    }
    inputRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, Math.max(flat.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (flat[active]) choose(flat[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    // Les flèches gauche/droite restent au champ, pas à la navigation du planning.
    event.stopPropagation();
  };

  const isCurrent = (entry) => selection && selection.kind === entry.kind && selection.key === entry.key;

  const renderResults = () => {
    if (listsState === "loading" && !entries.length) {
      return <LoadingSkeleton card={false} rows={4} avatar label="Chargement des salles, profs et étudiants…" className="p-4" />;
    }
    if (listsState === "error" && !entries.length) {
      return (
        <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <TriangleAlert size={22} />
          </span>
          <p className="font-semibold text-secondary">La liste n'a pas pu être chargée</p>
          <p className="max-w-xs text-sm text-gray-500">Vérifie ta connexion, puis réessaie.</p>
          <button
            type="button"
            onClick={onRetryLists}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-secondary px-5 text-sm font-semibold text-white"
          >
            <RotateCw size={16} /> Réessayer
          </button>
        </div>
      );
    }
    if (browsing) {
      return (
        <div className="px-4 pb-6 pt-2">
          {renderSections()}
          <div className={recentEntries.length ? "mt-6" : "mt-2"}>
            <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Parcourir</p>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map((name) => {
                const Icon = ICONS[name];
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => pickFilter(name)}
                    className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-gray-200 bg-white px-2 text-sm font-medium text-secondary active:bg-gray-50"
                  >
                    <Icon size={20} className="text-primary" aria-hidden="true" />
                    {KIND_LABELS[name].many}
                    <span className="text-xs font-normal text-gray-500">{counts[name]}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 px-1 text-sm text-gray-500">
              Tape un nom : une salle (ex. B204), un prof ou un étudiant, ou son groupe.
            </p>
          </div>
        </div>
      );
    }
    if (!total) {
      return (
        <div role="status" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Search size={22} />
          </span>
          <p className="font-semibold text-secondary">
            {query.trim() ? `Aucun résultat pour « ${query.trim()} »` : "Rien à afficher"}
          </p>
          <p className="max-w-xs text-sm text-gray-500">
            Vérifie l'orthographe ou essaie le début du nom.
          </p>
          {kind !== "all" && (
            <button
              type="button"
              onClick={() => pickFilter("all")}
              className="inline-flex min-h-[44px] items-center rounded-full border border-gray-200 px-5 text-sm font-semibold text-secondary"
            >
              Chercher partout
            </button>
          )}
        </div>
      );
    }
    return <div className="px-4 pb-6 pt-2">{renderSections()}</div>;
  };

  const renderSections = () => {
    let index = -1;
    return (
      <ul id={listId} role="listbox" aria-label="Résultats" className="space-y-5">
        {sections.map((section) => (
          <li key={section.id} role="presentation">
            <p className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {section.id === "recents" && <History size={13} aria-hidden="true" />}
              {section.title}
              {section.total !== undefined && <span className="font-normal">· {section.total}</span>}
            </p>
            <ul role="presentation" className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white">
              {section.items.map((entry) => {
                index += 1;
                const position = index;
                const current = isCurrent(entry);
                return (
                  <li
                    key={`${entry.kind}:${entry.key}`}
                    id={`${baseId}-option-${position}`}
                    role="option"
                    aria-selected={position === active}
                    onClick={() => choose(entry)}
                    onMouseEnter={() => setActive(position)}
                    className={`flex min-h-[56px] cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0 ${
                      position === active ? "bg-primary/5" : ""
                    } active:bg-primary/10`}
                  >
                    <KindIcon kind={entry.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.95rem] font-medium text-secondary">
                        <Highlighted label={entry.label} query={query} />
                      </span>
                      <span className="block truncate text-xs text-gray-500">
                        {entry.kind === "students" ? entry.detail : KIND_LABELS[entry.kind].one}
                        {current && " · affiché"}
                      </span>
                    </span>
                    {current && <Check size={18} className="shrink-0 text-primary" aria-label="Affiché sur le planning" />}
                  </li>
                );
              })}
            </ul>
            {section.kind && section.total > section.items.length && (
              kind === "all" ? (
                <button
                  type="button"
                  onClick={() => pickFilter(section.kind)}
                  className="mt-1 min-h-[44px] w-full rounded-xl px-3 text-left text-sm font-semibold text-primary"
                >
                  Voir les {section.total} {KIND_LABELS[section.kind].many.toLowerCase()}
                </button>
              ) : (
                <p className="mt-2 px-1 text-sm text-gray-500">
                  {section.total - section.items.length} autres : précise ta recherche.
                </p>
              )
            )}
          </li>
        ))}
      </ul>
    );
  };

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={isMobile ? "true" : undefined}
      aria-label="Rechercher dans l'emploi du temps"
      className={
        isMobile
          ? "fixed inset-0 z-[1500] flex flex-col bg-gray-50"
          : "absolute left-0 right-0 top-0 z-[60] flex max-h-[70vh] min-w-[22rem] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 shadow-2xl"
      }
      style={isMobile ? { paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" } : undefined}
    >
      <div className="border-b border-gray-200 bg-white px-2 pb-2 pt-2">
        <div className="flex items-center gap-1">
          {isMobile && (
            <button
              type="button"
              onClick={close}
              aria-label="Fermer la recherche"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary active:bg-gray-100"
            >
              <ArrowLeft size={22} />
            </button>
          )}
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search size={18} className="pointer-events-none absolute left-3 text-gray-400" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={flat[active] ? `${baseId}-option-${active}` : undefined}
              aria-label="Salle, prof ou étudiant"
              placeholder="Salle, prof ou étudiant"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck="false"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-11 text-base text-secondary outline-none focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Effacer la recherche"
                className="absolute right-0 flex h-11 w-11 items-center justify-center rounded-full text-gray-500"
              >
                <X size={18} />
              </button>
            )}
          </div>
          {!isMobile && (
            <button
              type="button"
              onClick={close}
              aria-label="Fermer la recherche"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div role="group" aria-label="Filtrer" className="mt-2 flex gap-2 overflow-x-auto px-1 pb-0.5">
          {FILTERS.map((filter) => (
            <button
              key={filter.kind}
              type="button"
              aria-pressed={kind === filter.kind}
              onClick={() => pickFilter(filter.kind)}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                kind === filter.kind
                  ? "border-secondary bg-secondary text-white"
                  : "border-gray-200 bg-white text-secondary"
              }`}
            >
              {filter.label}
              {filter.kind !== "all" && (
                <span className={kind === filter.kind ? "text-white/70" : "text-gray-400"}>{counts[filter.kind]}</span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain">{renderResults()}</div>
      <p className="sr-only" aria-live="polite">
        {browsing ? "" : `${total} résultat${total > 1 ? "s" : ""}`}
      </p>
    </div>
  );

  const SelectionIcon = selection ? ICONS[selection.kind] : Search;

  return (
    <div className="relative w-full">
      {selection ? (
        <div className="flex min-h-[48px] items-center gap-2 rounded-xl border border-primary/30 bg-white pl-2 shadow-sm">
          <button
            ref={triggerRef}
            type="button"
            onClick={openSearch}
            aria-haspopup="dialog"
            className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
              <SelectionIcon size={16} />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold text-secondary">
                {KIND_LABELS[selection.kind].one} · {selection.label}
              </span>
              <span className="block truncate text-xs text-gray-500" aria-live="polite">
                {selectionState === "loading"
                  ? "Chargement de son emploi du temps…"
                  : selectionState === "error"
                    ? "Emploi du temps indisponible"
                    : selectionState === "ready" && selectionCount === 0
                      ? "Aucun cours trouvé"
                      : "Superposé à ton planning · toucher pour changer"}
              </span>
            </span>
          </button>
          {selectionState === "error" && (
            <button
              type="button"
              onClick={onRetrySelection}
              aria-label="Réessayer de charger cet emploi du temps"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-gray-100"
            >
              <RotateCw size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            aria-label={`Retirer ${selection.label} du planning`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
          >
            <X size={18} />
          </button>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={openSearch}
          aria-haspopup="dialog"
          className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border border-gray-200 bg-white/90 px-3.5 text-left text-[0.95rem] text-gray-500 shadow-sm hover:border-primary/40"
        >
          <Search size={18} className="shrink-0 text-gray-400" aria-hidden="true" />
          <span className="truncate">Rechercher une salle, un prof, un étudiant</span>
        </button>
      )}
      {open && (isMobile ? ReactDOM.createPortal(panel, document.body) : panel)}
    </div>
  );
};

export default CalendarSearch;
