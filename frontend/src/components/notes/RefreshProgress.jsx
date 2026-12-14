import React from "react";
import { Check, RefreshCw } from "lucide-react";

// Barre de mise à jour des notes. La progression est simulée par la page : elle
// n'est donc pas annoncée en pourcentage aux lecteurs d'écran.
const RefreshProgress = ({ progress, label }) => {
  const done = progress >= 100;
  const Icon = done ? Check : RefreshCw;

  return (
    <div
      className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-lg transition-colors duration-300 ${
        done ? "border-emerald-200 shadow-emerald-500/10" : "border-primary/15 shadow-primary/10"
      }`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-colors duration-300 ${
            done ? "bg-emerald-500" : "bg-gradient-to-br from-primary to-primary-dark"
          }`}
        >
          <Icon className={`h-5 w-5 ${done ? "" : "animate-spin motion-reduce:animate-none"}`} />
        </span>
        <div role="status">
          <p className="text-sm font-semibold text-gray-900">
            {done ? "Notes à jour" : "Mise à jour de tes notes"}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">{done ? "Tout est prêt" : `${label}…`}</p>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Mise à jour des notes"
        className="mt-4 h-2.5 overflow-hidden rounded-full bg-primary/10"
      >
        <div
          className={`relative h-full overflow-hidden rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${
            done ? "bg-emerald-500" : "bg-gradient-to-r from-primary-dark to-primary"
          }`}
          style={{ width: `${progress}%` }}
        >
          {!done && <span aria-hidden="true" className="notes-progress-shine" />}
        </div>
      </div>
    </div>
  );
};

export default RefreshProgress;
