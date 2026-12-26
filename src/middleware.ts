import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/** Refreshes the Supabase session on every request and sends signed-out visitors to /login. */
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: { headers: req.headers } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) req.cookies.set(name, value);
          res = NextResponse.next({ request: { headers: req.headers } });
          for (const { name, value, options } of list) res.cookies.set(name, value, options);
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // Behind a tunnel or proxy, nextUrl holds the server's own address (localhost), not the visitor's.
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host) url.host = host;
    if (host && !host.includes(":")) url.port = "";
    const redirect = NextResponse.redirect(url);
    for (const c of res.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }
  return res;
}

export const config = {
  // everything except the login page, static assets and Next internals
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|logo.svg).*)"],
};
