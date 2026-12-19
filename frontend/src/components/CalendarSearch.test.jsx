import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import CalendarSearch from "./CalendarSearch";

vi.mock("../utils/analytics", () => ({ trackProductEvent: vi.fn() }));

const lists = {
  users: [{ userName: "jdupont", displayName: "Jeanne Dupont", group: "G1" }],
  professors: [{ prof: "M. Bérard", position: 1 }],
  rooms: [{ salle: "B204", position: 1 }, { salle: "A101", position: 2 }, { salle: "", position: 3 }],
};

function setup(props = {}) {
  const handlers = { onSelect: vi.fn(), onClear: vi.fn(), onRetryLists: vi.fn(), onRetrySelection: vi.fn() };
  const view = render(<CalendarSearch {...lists} {...handlers} isMobile {...props} />);
  return { ...handlers, ...view };
}

beforeEach(() => localStorage.clear());

test("chemin principal : chercher une salle, la choisir, la retrouver dans les récents", () => {
  const { onSelect } = setup();
  fireEvent.click(screen.getByRole("button", { name: /rechercher une salle, un prof, un étudiant/i }));
  const dialog = screen.getByRole("dialog", { name: /rechercher dans l'emploi du temps/i });
  fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "b2" } });

  const option = within(dialog).getByRole("option", { name: /B204/ });
  expect(within(dialog).queryByRole("option", { name: /Bérard/ })).toBeNull();
  fireEvent.click(option);

  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ kind: "rooms", key: "B204", label: "B204" }));
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /rechercher une salle/i }));
  expect(screen.getByText("Récents")).toBeInTheDocument();
  expect(screen.getByRole("option", { name: /B204/ })).toBeInTheDocument();
});

test("accents, profs et étudiants dans le même champ ; le clavier choisit", () => {
  const { onSelect } = setup();
  fireEvent.click(screen.getByRole("button", { name: /rechercher une salle/i }));
  const input = screen.getByRole("combobox");
  fireEvent.change(input, { target: { value: "berard" } });
  expect(screen.getByRole("option", { name: /Bérard/ })).toBeInTheDocument();
  fireEvent.change(input, { target: { value: "g1" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ kind: "students", key: "jdupont" }));
});

test("filtres, aucun résultat, et liste en erreur", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: /rechercher une salle/i }));
  fireEvent.click(within(screen.getByRole("group", { name: "Filtrer" })).getByRole("button", { name: /^Salles/ }));
  // Une salle sans nom n'est plus proposée.
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    expect.stringContaining("A101"),
    expect.stringContaining("B204"),
  ]);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
  expect(screen.getByText(/Aucun résultat pour « zzz »/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Chercher partout" }));
  expect(screen.getByRole("button", { name: "Tout" })).toHaveAttribute("aria-pressed", "true");
});

test("listes indisponibles : Réessayer ; une sélection se retire", () => {
  const { onRetryLists, onClear, unmount } = setup({ users: [], professors: [], rooms: [], listsState: "error" });
  fireEvent.click(screen.getByRole("button", { name: /rechercher une salle/i }));
  fireEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
  expect(onRetryLists).toHaveBeenCalled();
  unmount();

  const selected = setup({ selection: { kind: "rooms", key: "B204", label: "B204" }, selectionState: "ready",
    selectionCount: 3 });
  expect(screen.getByText("Salle · B204")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retirer B204 du planning" }));
  expect(selected.onClear).toHaveBeenCalled();
  expect(onClear).not.toHaveBeenCalled();
});
