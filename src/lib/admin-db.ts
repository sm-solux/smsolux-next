import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  isAdminBypassEnabled,
  isAdminEmailAllowed,
} from "@/lib/admin-access";

export class AdminDatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminDatabaseError";
  }
}

// 미들웨어와 같은 방식으로 JWT를 로컬 검증한다. 인증 서버 왕복이 없어
// 미들웨어와 서버(화면 조회, 서버 액션)에서 두 번 확인해도 비용이 거의 들지 않는다.
async function getAdminSession() {
  const sessionClient = await createClient();
  const { data, error } = await sessionClient.auth.getClaims();
  const email = data?.claims.email;
  const hasAllowedSession =
    !error && typeof email === "string" && isAdminEmailAllowed(email);

  return { sessionClient, hasAllowedSession, error };
}

// 관리자 화면의 조회용. 서비스 키는 RLS를 건너뛰므로, 미들웨어가 뚫려도
// 비공개 데이터가 보이지 않게 여기서 한 번 더 확인한다.
export async function getAdminReadClient() {
  const { sessionClient, hasAllowedSession, error } = await getAdminSession();

  if (!isAdminBypassEnabled() && !hasAllowedSession) {
    // 인증 키 조회 실패처럼 확인 자체를 못 한 경우다. 로그인 화면으로 보내면,
    // 확인에 성공한 미들웨어가 다시 돌려보내 두 화면 사이를 계속 오간다.
    if (error) {
      console.error("관리자 로그인 상태 확인 실패:", error);
      throw new AdminDatabaseError("로그인 상태를 확인하지 못했습니다.");
    }

    redirect("/admin/login");
  }

  return getSupabaseAdminClient() ?? sessionClient;
}

export async function requireAdminDatabase() {
  const { sessionClient, hasAllowedSession } = await getAdminSession();

  if (!isAdminBypassEnabled() && !hasAllowedSession) {
    throw new AdminDatabaseError("관리자 로그인이 필요합니다.");
  }

  const serviceRoleClient = getSupabaseAdminClient();

  if (serviceRoleClient) {
    return serviceRoleClient;
  }

  if (hasAllowedSession) {
    return sessionClient;
  }

  throw new AdminDatabaseError(
    "개발 로그인 우회 상태에서 DB를 수정하려면 SUPABASE_SERVICE_ROLE_KEY가 필요합니다."
  );
}
