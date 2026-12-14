import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "framer-motion";
import NotesV2 from "./NotesV2";
import { fetchApi } from "../utils/api";

vi.mock("../utils/api", () => ({ fetchApi: vi.fn() }));
vi.mock("./InlineFeedbackModal", () => ({ default: () => null }));
vi.mock("../App", async () => {
  const { createContext } = await import("react");
  return { UserContext: createContext(null) };
});

import { UserContext } from "../App";

const user = { userName: "eleve", hasPassword: true, ent_username: "eleve" };

const notes = (extra = {}) => ({
  snapshot: { id: "snapshot-1", createdAt: "2026-12-14T08:00:00Z", status: "success", ...extra },
  hiddenRules: [],
  data: {
    userGroup: "A1",
    ueSections: [],
    unmappedModules: [],
    modules: [{
      moduleName: "Mathématiques", average: 14, coefficient: 2,
      entries: [{ fingerprint: "f1", moduleName: "Mathématiques", assessmentName: "DS 1", numericGrade: 14, gradeRaw: "14", coefficient: 1 }],
    }],
  },
  credentials: { entUsername: "eleve", hasStoredPassword: true },
});
const nothing = { snapshot: null, hiddenRules: [], data: null, credentials: { hasStoredPassword: true } };

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const after = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

// Chaque adresse répond avec ce que le test décide, au délai qu'il décide.
const serve = ({ grades = () => reply(notes()), refresh = () => reply(notes()) } = {}) =>
  fetchApi.mockImplementation(async (url) => {
    if (url === "/api/grades") return grades();
    if (url === "/api/grades/refresh") return refresh();
    return reply({ hasStoredPassword: true, entUsername: "eleve" });
  });

const page = async (ms = 0) => {
  render(<UserContext.Provider value={{ user, setUser: vi.fn() }}><NotesV2 /></UserContext.Provider>);
  await wait(ms);
};
const update = () => screen.getByRole("button", { name: /Mettre à jour/ });
const bar = () => screen.queryByRole("progressbar", { name: /notes/ });
const click = async (element, ms = 0) => {
  await act(async () => { fireEvent.click(element); });
  await wait(ms);
};
const refreshes = () => fetchApi.mock.calls.filter(([url]) => url === "/api/grades/refresh").length;

beforeAll(() => { MotionGlobalConfig.skipAnimations = true; });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("n'affiche rien avant 300 ms, puis un squelette et une barre indéterminée", async () => {
  serve({ grades: () => after(2000, reply(notes())) });
  await page(299);
  expect(bar()).not.toBeInTheDocument();
  expect(screen.queryByTestId("notes-skeleton")).not.toBeInTheDocument();
  expect(screen.queryByText(/Aucune note|Pas encore de notes/)).not.toBeInTheDocument();

  await wait(2);
  expect(screen.getByTestId("notes-skeleton")).toBeInTheDocument();
  expect(bar()).not.toHaveAttribute("aria-valuenow");
  expect(screen.getByRole("status")).toHaveTextContent("Chargement de tes notes");
  expect(document.querySelector("[aria-busy='true']")).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("%");

  await wait(2000);
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();
  expect(screen.queryByTestId("notes-skeleton")).not.toBeInTheDocument();
  expect(document.querySelector("[aria-busy='true']")).not.toBeInTheDocument();
});

it("ne montre aucun chargement quand la réponse arrive en moins de 300 ms", async () => {
  serve({ refresh: () => after(100, reply(notes())) });
  await page(10);
  await click(update(), 50);
  expect(bar()).not.toBeInTheDocument();
  await wait(200);
  expect(bar()).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Notes à jour");
});

it("garde les notes, le focus et un seul envoi pendant l'actualisation", async () => {
  serve({ refresh: () => after(20000, reply(notes())) });
  await page(10);
  update().focus();
  await click(update(), 500);
  await click(update());

  expect(refreshes()).toBe(1);
  expect(update()).toHaveFocus();
  expect(update()).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();
  expect(screen.queryByTestId("notes-skeleton")).not.toBeInTheDocument();
  expect(bar()).not.toHaveAttribute("aria-valuenow");
  expect(screen.getByRole("status")).not.toHaveTextContent("lentement");

  await wait(8000);
  expect(screen.getByRole("status")).toHaveTextContent(
    "L'ENT répond lentement, on attend encore. Tes notes actuelles restent consultables.");

  await wait(12000);
  expect(screen.getByRole("status")).toHaveTextContent("Notes à jour");
  expect(update()).toHaveFocus();
  expect(update()).toHaveAttribute("aria-disabled", "false");
  await wait(2000);
  expect(bar()).not.toBeInTheDocument();
});

it("annonce une erreur, garde les anciennes notes et réessaie", async () => {
  let fail = true;
  serve({ refresh: () => (fail ? reply({ error: "Portail indisponible" }, 502) : reply(notes())) });
  await page(10);
  await click(update(), 10);

  expect(screen.getByRole("alert")).toHaveTextContent("Portail indisponible");
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();

  fail = false;
  await click(screen.getByRole("button", { name: "Réessayer" }), 10);
  expect(refreshes()).toBe(2);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(update()).toHaveFocus();
});

it("ne présente pas une erreur au premier chargement comme une page vide", async () => {
  let fail = true;
  serve({ grades: () => { if (fail) throw new TypeError("Failed to fetch"); return reply(notes()); } });
  await page(10);

  expect(screen.getByRole("alert")).toHaveTextContent("Impossible de charger les notes");
  expect(screen.getByRole("alert")).not.toHaveTextContent("Failed to fetch");
  expect(screen.queryByText(/Aucune note|Pas encore de notes/)).not.toBeInTheDocument();

  fail = false;
  await click(screen.getByRole("button", { name: "Réessayer" }), 10);
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("dit qu'il n'y a aucune note seulement après une réponse réussie et vide", async () => {
  serve({ grades: () => reply(nothing) });
  await page(10);
  expect(screen.getByText(/Aucune note disponible/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(bar()).not.toBeInTheDocument();
});

it("signale des données partielles sans masquer les notes reçues", async () => {
  serve({ grades: () => reply(notes({ status: "partial" })) });
  await page(10);
  expect(screen.getByText(/Notes partielles/)).toBeInTheDocument();
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();
});

it("recharge après un masquage sans vider la page", async () => {
  let loads = 0;
  serve({ grades: () => (++loads === 1 ? reply(notes()) : after(2000, reply(notes()))) });
  await page(10);
  await click(screen.getByText("Mathématiques"), 10);
  await click(screen.getByRole("button", { name: /Masquer/ }), 500);

  expect(loads).toBe(2);
  expect(screen.getByText("Mathématiques")).toBeInTheDocument();
  expect(screen.queryByTestId("notes-skeleton")).not.toBeInTheDocument();
  expect(bar()).toBeInTheDocument();
});
