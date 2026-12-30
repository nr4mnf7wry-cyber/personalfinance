// Content-Security-Policy. Next 14 (App Router) insère ses propres scripts en ligne (charge utile RSC
// « self.__next_f.push(...) », différente à chaque page) : sans nonce posé par un middleware, script-src
// doit garder 'unsafe-inline' — une empreinte sha256 du script d'apparence le désactiverait et bloquerait
// l'application. Styles : 'unsafe-inline' (attributs style rendus côté serveur, jetons <style>).
// Ce qui protège ici : aucune origine tierce (connect-src 'self' : une injection ne peut pas exfiltrer
// les données vers un autre domaine), pas d'objet, pas de <base>, pas de formulaire externe, pas d'iframe.
const isDev = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Anciennes adresses -> nouvelle organisation des pages
  async redirects() {
    return [
      { source: "/explorer", destination: "/plan/analyse", permanent: false },
      { source: "/patrimoine/comptes", destination: "/plan#repartition", permanent: false },
      // Section « Plan » (Ce mois, Objectifs, Projection) et Fiscalité sous Patrimoine
      { source: "/budget", destination: "/plan", permanent: false },
      { source: "/budget/analyse", destination: "/plan/analyse", permanent: false },
      // Objectifs : intégrés au Plan annuel (les paramètres ?objectif=, ?nouveau=1… sont conservés)
      { source: "/plan/objectifs", destination: "/plan/annuel", permanent: false },
      { source: "/objectifs", destination: "/plan/annuel", permanent: false },
      { source: "/objectifs/nouveau", destination: "/plan/annuel?nouveau=1", permanent: false },
      { source: "/plan/objectifs/nouveau", destination: "/plan/annuel?nouveau=1", permanent: false },
      { source: "/plan/objectifs/:id", destination: "/plan/annuel?objectif=:id", permanent: false },
      { source: "/objectifs/:id", destination: "/plan/annuel?objectif=:id", permanent: false },
      { source: "/projeter", destination: "/plan/projection", permanent: false },
      { source: "/projeter/simulateur", destination: "/plan/projection", permanent: false },
      { source: "/projeter/fiscalite", destination: "/patrimoine/fiscalite", permanent: false },
      // Pages retirées (simplification) : leurs anciennes adresses mènent à l'endroit où l'information vit désormais
      { source: "/dashboard/signaux", destination: "/dashboard", permanent: false },
      { source: "/dashboard/revues", destination: "/dashboard", permanent: false },
      { source: "/budget/recurrents", destination: "/parametres/charges-fixes", permanent: false },
      { source: "/patrimoine/succession/:path*", destination: "/patrimoine", permanent: false },
      { source: "/patrimoine/succession", destination: "/patrimoine", permanent: false },
      { source: "/patrimoine/actions-employeur", destination: "/patrimoine/investissements?vue=positions&origine=employeur", permanent: false },
      { source: "/patrimoine/epargne-pension", destination: "/patrimoine/investissements?vue=pension", permanent: false },
      { source: "/parametres/signaux", destination: "/parametres", permanent: false },
    ];
  },
  // En-têtes de sécurité
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: CSP },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
};
module.exports = nextConfig;
