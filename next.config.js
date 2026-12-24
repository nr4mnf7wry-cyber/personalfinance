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
      { source: "/objectifs", destination: "/plan/objectifs", permanent: false },
      { source: "/objectifs/nouveau", destination: "/plan/objectifs?nouveau=1", permanent: false },
      { source: "/plan/objectifs/nouveau", destination: "/plan/objectifs?nouveau=1", permanent: false },
      { source: "/plan/objectifs/:id", destination: "/plan/objectifs?objectif=:id", permanent: false },
      { source: "/objectifs/:id", destination: "/plan/objectifs?objectif=:id", permanent: false },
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
  // En-têtes de sécurité de base
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
module.exports = nextConfig;
