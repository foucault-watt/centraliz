import React from "react";
import { render, screen } from "@testing-library/react";
import RefreshProgress from "./RefreshProgress";

it("annonce l'étape et expose une barre de progression sans pourcentage annoncé", () => {
  render(<RefreshProgress progress={40} label="Récupération du CSV" />);
  expect(screen.getByRole("status")).toHaveTextContent("Récupération du CSV");
  const bar = screen.getByRole("progressbar", { name: "Mise à jour des notes" });
  expect(bar).not.toHaveAttribute("aria-valuenow");
  expect(bar.firstChild).toHaveStyle({ width: "40%" });
});

it("passe à l'état terminé à 100 %", () => {
  render(<RefreshProgress progress={100} label="Finalisation" />);
  expect(screen.getByRole("status")).toHaveTextContent("Notes à jour");
  expect(screen.getByRole("status")).not.toHaveTextContent("Finalisation");
});
