import { NextResponse, type NextRequest } from "next/server"
import {
  LOCALE_COOKIE,
  getLocaleFromPath,
  hasLocalePrefix,
  resolveRequestLocale,
  stripLocaleFromPath,
  withLocale,
} from "@/lib/i18n/path-locale"

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // Skip Next internals / static assets (matcher also filters most of these).
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.includes(".")
  ) {
    return NextResponse.next()
  }

  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value
  const locale = resolveRequestLocale(pathname, cookieLocale)

  if (!hasLocalePrefix(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = withLocale(pathname, locale)
    const response = NextResponse.redirect(url)
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    })
    return response
  }

  const pathLocale = getLocaleFromPath(pathname) ?? locale
  const stripped = stripLocaleFromPath(pathname)
  const url = request.nextUrl.clone()
  url.pathname = stripped
  url.search = search

  const response = NextResponse.rewrite(url)
  response.cookies.set(LOCALE_COOKIE, pathLocale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
