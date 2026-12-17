import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/explore" || path === "/Explorer") {
    const url = request.nextUrl.clone();
    url.pathname = "/Explore";
    return NextResponse.redirect(url, 308);
  }
  if (path === "/Explore") {
    const url = request.nextUrl.clone();
    url.pathname = "/explore";
    return NextResponse.rewrite(url);
  }
  if (path === "/land") {
    const url = request.nextUrl.clone();
    url.pathname = "/Land";
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/explore", "/Explorer", "/Explore", "/land", "/Land"] };
