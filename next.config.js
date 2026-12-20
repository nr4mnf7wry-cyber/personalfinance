/** @type {import('next').NextConfig} */
const nextConfig = {
  // Anciennes adresses -> nouvelle organisation des pages
  async redirects() {
    return [
      { source: "/explorer", destination: "/budget/analyse", permanent: false },
      { source: "/patrimoine/comptes", destination: "/budget#repartition", permanent: false },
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
