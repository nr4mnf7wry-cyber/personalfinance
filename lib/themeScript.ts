// Script d'apparence exécuté avant le premier affichage (app/layout.tsx) — module serveur, sans "use client".
// Même clé que lib/hooks/useThemeMode.ts : clair par défaut, sombre ou comme l'appareil.
/** Menu latéral réduit (préférence de l'appareil), appliqué avant le premier affichage comme le thème. */
export const RAIL_KEY = "menu-reduit";
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('theme');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.setAttribute('data-theme','dark');if(localStorage.getItem('${RAIL_KEY}')==='1')document.documentElement.classList.add('side-rail')}catch(e){}})();`;
