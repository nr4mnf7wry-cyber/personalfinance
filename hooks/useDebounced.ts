"use client";
import { useEffect, useState } from "react";

/** Valeur stabilisée : suit `value` seulement après `ms` sans changement (recalculs après la dernière frappe).
 *  L'enregistrement automatique reste séparé : il lit la valeur immédiate. */
export function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (Object.is(v, value)) return;
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
