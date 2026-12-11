import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

// Keep builds and E2E assets separate from a user's running development server.
export default function config(phase) {
  const vercelDeploymentHost = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
    : process.env.VERCEL_URL;
  const vercelApiBase = vercelDeploymentHost ? `https://${vercelDeploymentHost}/api` : undefined;
  const configuredApiBase =
    process.env.NEXT_PUBLIC_E2E_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    vercelApiBase ??
    `http://127.0.0.1:${process.env.API_PORT ?? "3001"}/api`;
  const apiOrigin =
    process.env.BUDGETMAP_API_PROXY_TARGET ??
    configuredApiBase.replace(/\/api\/?$/, "");
  if (process.env.NODE_ENV === "production") {
    let parsedApiOrigin;
    try {
      parsedApiOrigin = new URL(apiOrigin);
    } catch {
      throw new Error("Configure an absolute HTTPS API proxy target in production.");
    }
    if (parsedApiOrigin.protocol !== "https:" || parsedApiOrigin.username || parsedApiOrigin.password) {
      throw new Error("The production API proxy target must use HTTPS and contain no credentials.");
    }
  }
  return {
    devIndicators: false,
    distDir:
      process.env.BUDGETMAP_NEXT_DIST ??
      (process.env.VERCEL === "1"
        ? ".next"
        : phase === PHASE_DEVELOPMENT_SERVER
          ? ".next"
          : ".next-build"),
    async rewrites() {
      return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
    },
    async headers() {
      return [{
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      }];
    },
  };
}
