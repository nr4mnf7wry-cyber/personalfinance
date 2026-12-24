import { msg } from "@/lib/i18n/ui";
// États d'interface partagés : chargement, vide, erreur — pour que toutes les pages
// se comportent de la même façon.
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-gray-200/70 ${className}`} aria-hidden="true" />;
}

export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{msg("ui.familyFile.chargement")}</span>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
      </div>
      <div className="card p-5 space-y-3">
        {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-8" />)}
      </div>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    // Une phrase, une action — jamais un graphique ou un tableau vide
    <div className="empty-state">
      <p className="font-medium text-ink">{title}</p>
      {hint && <p className="text-small text-muted mt-1 max-w-prose">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card p-6 border-negative/30" role="alert">
      <p className="font-medium text-negative">{msg("ui.states.un_probleme_est_survenu")}</p>
      <p className="text-sm text-gray-600 mt-1">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">
          {msg("ui.states.reessayer")}
        </button>
      )}
    </div>
  );
}
