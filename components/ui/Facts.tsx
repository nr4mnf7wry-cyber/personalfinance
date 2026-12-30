// Faits d'une fiche : un nom, une valeur. Rien d'autre.
export type Fact = { label: string; value: React.ReactNode; sub?: React.ReactNode };
export default function Facts({ items, title }: { items: (Fact | false | null | undefined)[]; title?: string }) {
  return (
    <section aria-label={title}>
      {title && <h2 className="text-h2 text-ink mb-3">{title}</h2>}
      <dl className="facts">
        {items.filter((x): x is Fact => !!x).map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}{f.sub && <small>{f.sub}</small>}</dd></div>)}
      </dl>
    </section>
  );
}
