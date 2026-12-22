import clsx from "clsx";
import { ACQ_LABEL, EMPLOYER_ACQ, LOT_STATUS_LABEL, type AcquisitionType, type LotStatus } from "@/lib/finance/lots";
import { formatDate } from "@/lib/format";

// Badges de lot : origine (achat, plan, matching, gratuites, RSU…) et statut (non acquis, bloqué, disponible).
// Les lots reçus de l'employeur ont un accent neutre dédié (violet sourd), jamais le vert des gains.
export function AcqBadge({ type, className }: { type: AcquisitionType; className?: string }) {
  const employer = EMPLOYER_ACQ.has(type);
  return (
    <span className={clsx("inline-flex items-center rounded px-1.5 py-0.5 text-caption font-medium whitespace-nowrap border",
      employer ? "border-employer/25 bg-employer-soft text-employer" : "border-line bg-gray-50 text-gray-700", className)}>
      {ACQ_LABEL[type]}
    </span>
  );
}

export function LotStatusBadge({ status, lockUntil, vestDate }: { status: LotStatus; lockUntil?: string | null; vestDate?: string | null }) {
  const d = (x?: string | null) => (x ? formatDate(x) : "");
  const text = status === "locked" ? `Bloqué jusqu'au ${d(lockUntil)}` : status === "unvested" ? `Non acquis · ${d(vestDate)}` : LOT_STATUS_LABEL[status];
  const cls = status === "unvested" ? "bg-info-soft text-info" : status === "locked" ? "bg-warning-soft text-warning" : status === "available" ? "bg-gray-100 text-gray-700" : "bg-gray-50 text-muted";
  return <span className={clsx("inline-flex items-center rounded px-1.5 py-0.5 text-caption font-medium whitespace-nowrap", cls)}>{text}</span>;
}
