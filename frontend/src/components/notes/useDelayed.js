import { useEffect, useState } from "react";

// Vrai seulement quand « active » l'est resté pendant « delay » millisecondes.
export default function useDelayed(active, delay) {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) {
      setElapsed(false);
      return undefined;
    }
    const timer = setTimeout(() => setElapsed(true), delay);
    return () => clearTimeout(timer);
  }, [active, delay]);

  return active && elapsed;
}
