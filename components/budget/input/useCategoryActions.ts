"use client";
// Actions sur les catégories depuis la saisie du mois (ajout, renommage, suppression, arrêt, drapeaux, groupe).
// L'état reste dans InputClient : le hook reçoit les valeurs et setters du rendu courant.
import type { Category } from "@/components/budget/input/shared";
import type { useConfirm } from "@/components/ui/Dialog";
import { sendJson } from "@/lib/api";
import type { Group } from "@/lib/budget/categories";
import { patchCategory } from "@/lib/budget/sameName";
import type { Dispatch, SetStateAction } from "react";

export function useCategoryActions({ confirmDialog, refetchCategories, newCatName, setNewCatName, newCatExpiry, setNewCatExpiry, setAmounts, setStoppingCategoryId, setMenuOpenId, report }: {
  confirmDialog: ReturnType<typeof useConfirm>; refetchCategories: () => void;
  newCatName: Record<Group, string>; setNewCatName: Dispatch<SetStateAction<Record<Group, string>>>;
  newCatExpiry: Record<Group, string>; setNewCatExpiry: Dispatch<SetStateAction<Record<Group, string>>>;
  setAmounts: Dispatch<SetStateAction<Record<string, number | undefined>>>;
  setStoppingCategoryId: (id: string | null) => void; setMenuOpenId: (id: string | null) => void;
  /** erreur à afficher (null = rien) */ report: (error: string | null) => void;
}) {
  async function handleAddCategory(group: Group, revenue?: { name: string; ownerId?: string | null }) {
    const name = (revenue?.name ?? newCatName[group]).trim();
    if (!name) return;
    const res = await sendJson("/api/categories", "POST", { group, name, ...(revenue?.ownerId !== undefined ? { ownerId: revenue.ownerId } : {}), expiresAt: newCatExpiry[group] || null });
    if (res.ok) {
      setNewCatName((s) => ({ ...s, [group]: "" }));
      setNewCatExpiry((s) => ({ ...s, [group]: "" }));
      refetchCategories();
    }
  }

  async function handleRenameCategory(cat: Category, newName: string) {
    if (!newName.trim() || newName.trim() === cat.name) return;
    report(await patchCategory(cat, { name: newName.trim() }, confirmDialog));
    refetchCategories();
  }

  async function handleDeleteCategory(cat: Category) {
    if (!(await confirmDialog({ title: `Supprimer la catégorie « ${cat.name} » ?`, message: "Elle disparaîtra du formulaire pour tous les mois. L'historique déjà saisi est conservé.", confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/categories/${cat.id}`, "DELETE");
    setAmounts((a) => {
      const { [cat.id]: _, ...rest } = a;
      return rest;
    });
    refetchCategories();
  }

  // Arrête une catégorie à partir d'un mois donné (inclus), sans toucher aux mois
  // antérieurs : ni le formulaire pour les mois passés, ni l'historique ne sont affectés.
  async function handleStopCategory(cat: Category, stopYear: number, stopMonth: number) {
    // dernier mois encore actif = le mois juste avant celui choisi
    const lastActiveMonth = stopMonth === 1 ? 12 : stopMonth - 1;
    const lastActiveYear = stopMonth === 1 ? stopYear - 1 : stopYear;
    await fetch(`/api/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresAt: new Date(lastActiveYear, lastActiveMonth - 1, 1).toISOString() }),
    });
    setStoppingCategoryId(null);
    refetchCategories();
  }

  async function handleToggleFlag(cat: Category, flag: "isInvestment" | "isAdjustment") {
    await sendJson(`/api/categories/${cat.id}`, "PATCH", { [flag]: !cat[flag] });
    refetchCategories();
  }

  async function handleSetParentGroup(cat: Category, value: string) {
    await sendJson(`/api/categories/${cat.id}`, "PATCH", { parentGroup: value.trim() || null });
    refetchCategories();
  }

  // Bascule rapide entre dépense fixe et variable, directement depuis la saisie du mois
  // (jusqu'ici il fallait passer par l'historique pour changer le groupe d'une catégorie)
  async function handleSwitchFixedVariable(cat: Category) {
    const newGroup: Group = cat.group === "fixes" ? "variables" : "fixes";
    setMenuOpenId(null);
    report(await patchCategory(cat, { group: newGroup }, confirmDialog));
    refetchCategories();
  }

  return { handleAddCategory, handleRenameCategory, handleDeleteCategory, handleStopCategory, handleToggleFlag, handleSetParentGroup, handleSwitchFixedVariable };
}
