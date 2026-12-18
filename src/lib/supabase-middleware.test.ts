import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase-middleware";

// 실제 @supabase/ssr 클라이언트를 그대로 쓰고, 네트워크만 가짜 Supabase
// 인증 서버로 바꾼다. 클라이언트를 통째로 모킹하면 signOut이 쿠키를 다시 쓰는
// 라이브러리 동작까지 사라져서, 이 테스트가 잡으려는 버그가 재현되지 않는다.

const SUPABASE_URL = "http://fake.supabase.test";
const COOKIE_NAME = "sb-fake-auth-token";
const ALLOWED = "admin@example.com";
const NOT_ALLOWED = "stranger@example.com";

function base64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

// HS256 토큰은 getClaims가 서명을 직접 검증하지 않고 /auth/v1/user로
// 확인하므로, 서명은 아무 값이어도 된다.
function sessionCookie(email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const accessToken = [
    base64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    base64url(JSON.stringify({ sub: "user-1", email, role: "authenticated", exp })),
    base64url("signature"),
  ].join(".");
  const session = {
    access_token: accessToken,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { id: "user-1", email, aud: "authenticated", role: "authenticated" },
  };

  return `${COOKIE_NAME}=base64-${base64url(JSON.stringify(session))}`;
}

function request(path: string, email?: string) {
  return new NextRequest(`http://localhost${path}`, {
    headers: email ? { cookie: sessionCookie(email) } : {},
  });
}

function fakeAuthServer(email: string) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);

    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: "user-1", email, aud: "authenticated", role: "authenticated" });
    }
    if (url.includes("/auth/v1/logout")) {
      return new Response(null, { status: 204 });
    }

    return new Response("not found", { status: 404 });
  });
}

function sessionCookieCleared(response: Response) {
  return response.headers
    .getSetCookie()
    .some((cookie) => cookie.startsWith(`${COOKIE_NAME}=;`) && /Max-Age=0/i.test(cookie));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubEnv("ADMIN_ALLOWED_EMAILS", ALLOWED);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("관리자 미들웨어", () => {
  it("로그인하지 않으면 로그인 화면으로 보낸다", async () => {
    const response = await updateSession(request("/admin/recruit"));

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/admin/login");
    expect(location.searchParams.get("next")).toBe("/admin/recruit");
  });

  it("허용되지 않은 계정은 로그인 화면으로 보내고 세션 쿠키를 지운다", async () => {
    vi.stubGlobal("fetch", fakeAuthServer(NOT_ALLOWED));

    const response = await updateSession(request("/admin/recruit", NOT_ALLOWED));

    // 고치기 전에는 signOut이 쿠키를 쓰면서 응답이 "통과"로 바뀌어 200이 나왔다.
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/admin/login");
    expect(location.searchParams.get("error_description")).toBe(
      "허용된 관리자 계정이 아닙니다."
    );
    expect(sessionCookieCleared(response)).toBe(true);
  });

  it("허용되지 않은 계정이 로그인 화면에 오면 세션을 지우고 그 자리에 둔다", async () => {
    vi.stubGlobal("fetch", fakeAuthServer(NOT_ALLOWED));

    const response = await updateSession(request("/admin/login", NOT_ALLOWED));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/admin/login");
    expect(sessionCookieCleared(response)).toBe(true);
  });

  it("허용된 계정은 통과시킨다", async () => {
    vi.stubGlobal("fetch", fakeAuthServer(ALLOWED));

    const response = await updateSession(request("/admin/recruit", ALLOWED));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
