/**
 * site_settings 테이블의 key 이름.
 *
 * 조회 코드(site-settings.ts)와 파일을 나눈 이유: 클라이언트 컴포넌트인
 * Footer가 이 상수를 쓴다. 같은 파일에 두면 상수 하나 때문에 supabase-js
 * 전체가 모든 페이지의 클라이언트 번들에 들어간다.
 */
export const SITE_SETTING_KEYS = {
  kakaoOpenChatUrl: "kakao_open_chat_url",
} as const;
