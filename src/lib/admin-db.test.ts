import { beforeEach, describe, expect, it, vi } from "vitest";

// 미들웨어가 뚫려도 서버가 한 번 더 막는지 본다. 세션은 getClaims가 돌려주는
// 값만 바꿔 끼우고, 서비스 키 클라이언트는 표식 객체로 둔다.

const getClaims = vi.fn();
const sessionClient = { auth: { getClaims } };
const serviceRoleClient = { kind: "service-role" };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({
  createClient: async () => sessionClient,
}));
vi.mock("@/lib/supabase-admin", () => ({
  getSupabaseAdminClient: () => serviceRoleClient,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

const { getAdminReadClient, requireAdminDatabase } = await import("@/lib/admin-db");

function signedInAs(email: string | null) {
  getClaims.mockResolvedValue(
    email
      ? { data: { claims: { email } }, error: null }
      : { data: null, error: null }
  );
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ADMIN_ALLOWED_EMAILS", "admin@example.com");
});

describe.each([
  ["화면 조회(getAdminReadClient)", getAdminReadClient, /REDIRECT \/admin\/login/],
  ["저장·삭제(requireAdminDatabase)", requireAdminDatabase, /관리자 로그인이 필요합니다/],
])("%s", (_, getClient, rejected) => {
  it("로그인하지 않으면 막는다", async () => {
    signedInAs(null);
    await expect(getClient()).rejects.toThrow(rejected);
  });

  it("허용되지 않은 계정이면 막는다", async () => {
    signedInAs("stranger@example.com");
    await expect(getClient()).rejects.toThrow(rejected);
  });

  it("허용된 계정이면 서비스 키 클라이언트를 준다", async () => {
    signedInAs("admin@example.com");
    await expect(getClient()).resolves.toBe(serviceRoleClient);
  });
});
