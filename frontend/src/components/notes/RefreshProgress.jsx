import React from "react";
import { Check, RefreshCw } from "lucide-react";

// Barre de chargement des notes. Le serveur répond en une seule fois : la
// progression est donc indéterminée, sans pourcentage ni étapes. Les annonces
// aux lecteurs d'écran sont faites par la page.
const RefreshProgress = ({ title, message, done = false }) => {
  const Icon = done ? Check : RefreshCw;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-lg shadow-primary/10 sm:p-5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white ${
            done ? "bg-emerald-700" : "notes-progress-fill"
          }`}
        >
          <Icon className={`h-5 w-5 ${done ? "" : "animate-spin motion-reduce:animate-none"}`} />
        </span>
        <div>
          <p className="text-sm font-semibold text-gray-900">{title}</p>
          {message && <p className="mt-0.5 text-sm text-gray-700">{message}</p>}
        </div>
      </div>
      {done ? (
        <div aria-hidden="true" className="mt-4 h-2 rounded-full bg-emerald-700" />
      ) : (
        <div
          role="progressbar"
          aria-label="Chargement des notes"
          className="relative mt-4 h-2 overflow-hidden rounded-full bg-gray-200"
        >
          <div className="notes-progress-indeterminate notes-progress-fill" />
        </div>
      )}
    </div>
  );
};

export default RefreshProgress;
