import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminFeedbackNotif from "./AdminFeedbackNotif";
import { fetchApi } from "../utils/api";

vi.mock("../utils/api", () => ({ fetchApi: vi.fn() }));

const feedback = (id, day) => ({ id, created_at: `2026-11-${day}T10:00:00Z` });

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

it("signale les nouveaux retours, se ferme, et revient pour un plus récent", async () => {
  let feedbacks = [feedback(1, 10), feedback(2, 11)];
  fetchApi.mockImplementation(async () => ({ json: async () => ({ success: true, feedbacks }) }));
  render(<MemoryRouter><AdminFeedbackNotif /></MemoryRouter>);
  await wait(10);
  expect(screen.getByRole("link")).toHaveTextContent("2 nouveaux retours");
  expect(fetchApi).toHaveBeenCalledWith("/api/feedback/admin?status=new");

  fireEvent.click(screen.getByLabelText("Fermer"));
  await wait(60000);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();

  feedbacks = [feedback(3, 12)];
  await wait(60000);
  expect(screen.getByRole("link")).toHaveTextContent("1 nouveau retour");
});
