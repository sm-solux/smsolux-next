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

describe("인증 확인 자체가 실패한 경우(인증 키 조회 실패 등)", () => {
  beforeEach(() => {
    getClaims.mockResolvedValue({ data: null, error: new Error("fetch failed") });
  });

  // 로그인 화면으로 보내면, 확인에 성공한 미들웨어가 다시 관리자 화면으로
  // 돌려보내 두 화면 사이를 계속 오간다.
  it("화면 조회는 로그인 화면으로 보내지 않고 오류를 낸다", async () => {
    await expect(getAdminReadClient()).rejects.toThrow(/로그인 상태를 확인하지 못했습니다/);
  });

  it("저장·삭제는 막는다", async () => {
    await expect(requireAdminDatabase()).rejects.toThrow(/관리자 로그인이 필요합니다/);
  });
});
