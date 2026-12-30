import { FLAG_LABEL } from "@/lib/fplan/explain";
import type { GoalOutcome } from "@/lib/fplan/goalOutcomes";

const MISSING = ["goal_target_missing", "goal_date_missing", "goal_current_missing"];
/** Ce qui manque pour évaluer un objectif « À compléter » (cible, échéance, montant actuel). */
export const goalMissing = (g: GoalOutcome) => MISSING.filter((f) => g.explain.flags.includes(f)).map((f) => FLAG_LABEL[f]).join(" · ");
