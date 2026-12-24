// Export CSV — séparateur ";" et BOM UTF-8 pour une ouverture directe dans Excel (locale FR).
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    // neutralise l'injection de formules quand le fichier est ouvert dans un tableur (liste OWASP :
    // = + - @ tabulation retour chariot, après d'éventuels espaces) ; un nombre négatif simple reste tel quel
    const plainNumber = /^-\d+(\.\d+)?$/.test(s);
    const safe = !plainNumber && /^[\s]*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "\ufeff" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
