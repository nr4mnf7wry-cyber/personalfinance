// Traduction : une seule langue active (français). Les variables s'écrivent {nom} dans le texte.
// Ajouter une langue : copier lib/i18n/fr/ en nl/ ou en/ et traduire les valeurs.
export function makeMsg<D extends Record<string, string>>(dict: D) {
  return (key: keyof D & string, vars?: Record<string, string | number>): string => {
    const s: string = dict[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) : s;
  };
}
