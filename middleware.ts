export { default } from "next-auth/middleware";

export const config = {
  matcher: ["/dashboard/:path*", "/plan/:path*", "/objectifs/:path*", "/input/:path*", "/patrimoine/:path*", "/budget/:path*", "/projeter/:path*", "/parametres/:path*", "/admin/:path*", "/aide/:path*", "/aide"],
};
