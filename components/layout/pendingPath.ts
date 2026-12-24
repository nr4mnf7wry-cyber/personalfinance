"use client";
import { createContext, useContext } from "react";
// Adresse vers laquelle on est en train d'aller (retour visuel immédiat dans la navigation)
export const PendingPath = createContext<string | null>(null);
export const usePendingPath = () => useContext(PendingPath);
