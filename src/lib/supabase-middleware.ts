import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAdminEmailAllowed } from "@/lib/admin-access";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });
  type CookieToSet = {
    name: string;
    value: string;
    options?: Parameters<typeof response.cookies.set>[2];
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims는 프로젝트의 비대칭 서명 키(ES256)로 JWT를 그 자리에서 검증한다.
  // getUser처럼 요청마다 Supabase 인증 서버에 다녀오지 않으며, 만료된 토큰은
  // 이 호출 안에서 갱신되어 setAll로 쿠키에 다시 써진다.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims
    ? { email: typeof data.claims.email === "string" ? data.claims.email : null }
    : null;

  // 이동 응답을 만들 때는 그때까지 `response`에 쌓인 쿠키(토큰 갱신, 로그아웃
  // 시 삭제)를 옮겨 담는다. 이동 응답을 먼저 만들어 `response`에 넣어 두면,
  // 뒤이은 signOut이 setAll을 부르면서 `response`를 "통과" 응답으로 바꿔 버린다.
  const redirectTo = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    response.cookies
      .getAll()
      .forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  const rejectNotAllowed = async (url: URL) => {
    url.searchParams.set("error_description", "허용된 관리자 계정이 아닙니다.");
    await supabase.auth.signOut();
    return redirectTo(url);
  };

  const path = request.nextUrl.pathname;
  const isAdminRoute = path.startsWith("/admin");
  const isAdminLoginRoute = path === "/admin/login";

  if (isAdminRoute && !isAdminLoginRoute && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/login";
    redirectUrl.search = "";
    redirectUrl.searchParams.set("next", path);
    return redirectTo(redirectUrl);
  }

  if (
    isAdminRoute &&
    !isAdminLoginRoute &&
    user &&
    !isAdminEmailAllowed(user.email)
  ) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/login";
    redirectUrl.search = "";
    return rejectNotAllowed(redirectUrl);
  }

  if (isAdminLoginRoute && user) {
    if (!isAdminEmailAllowed(user.email)) {
      return rejectNotAllowed(request.nextUrl.clone());
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/home";
    redirectUrl.search = "";
    return redirectTo(redirectUrl);
  }

  return response;
}
