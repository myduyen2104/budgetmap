import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === "/api" || request.nextUrl.pathname.startsWith("/api/")) {
    const gatewaySecret = process.env.API_GATEWAY_SECRET;
    if (process.env.NODE_ENV === "production" && (!gatewaySecret || gatewaySecret.length < 32)) {
      return NextResponse.json({ error: "API gateway is not configured" }, { status: 503 });
    }
    if (gatewaySecret) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-budgetmap-gateway-key", gatewaySecret);
      const forwardedFor = process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP === "true"
        ? request.headers.get("x-vercel-forwarded-for")
        : undefined;
      const clientIp = forwardedFor?.split(",", 1)[0]?.trim();
      if (clientIp) requestHeaders.set("x-budgetmap-client-ip", clientIp);
      else requestHeaders.delete("x-budgetmap-client-ip");
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
    return NextResponse.next();
  }

  const nonce = btoa(crypto.randomUUID());
  const development = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${development ? " ws: http:" : ""}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export const config = {
  runtime: "nodejs",
  matcher: ["/api/:path*", "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
