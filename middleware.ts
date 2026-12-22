export { default } from "next-auth/middleware";

export const config = {
  matcher: ["/dashboard/:path*", "/input/:path*", "/patrimoine/:path*", "/budget/:path*", "/projeter/:path*", "/parametres/:path*", "/admin/:path*", "/aide/:path*", "/aide"],
};
