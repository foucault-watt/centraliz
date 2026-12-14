import React from "react";

const bar = "rounded bg-gray-200";

// Reprend la disposition des notes : un en-tête d'UE avec sa moyenne, des cartes
// de modules, et la colonne de droite sur grand écran.
const NotesSkeleton = () => (
  <div
    data-testid="notes-skeleton"
    aria-hidden="true"
    className="flex animate-pulse items-start gap-5 motion-reduce:animate-none"
  >
    <div className="min-w-0 flex-1 space-y-3">
      <div className="flex items-center justify-between">
        <div className={`${bar} h-4 w-40`} />
        <div className={`${bar} h-7 w-14 rounded-full`} />
      </div>
      {[55, 40, 65, 48].map((width) => (
        <div key={width} className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex-1 space-y-2">
            <div className={`${bar} h-3.5`} style={{ width: `${width}%` }} />
            <div className="h-3 w-24 rounded bg-gray-100" />
          </div>
          <div className={`${bar} h-7 w-14 rounded-full`} />
        </div>
      ))}
    </div>
    <div className="hidden w-72 shrink-0 space-y-4 lg:block">
      {[0, 1].map((box) => (
        <div key={box} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
          <div className={`${bar} h-3 w-24`} />
          <div className="h-3 w-full rounded bg-gray-100" />
          <div className="h-3 w-4/5 rounded bg-gray-100" />
        </div>
      ))}
    </div>
  </div>
);

export default NotesSkeleton;
