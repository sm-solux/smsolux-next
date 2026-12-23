# SOLUX 공식 웹사이트

숙명여자대학교 프로그래밍 중앙 동아리 **SOLUX**의 공식 웹사이트입니다.
동아리 소개, 프로젝트 아카이브, 활동, 모집 공고를 보여 주고, 운영진은 관리자 화면에서 내용을 직접 고칩니다.

**<https://sm-solux.dev>**

## 주요 기능

- **메인:** 동아리 소개, 활동 후기, 지원 안내
- **프로젝트:** 기수·학기별 프로젝트 아카이브
- **활동:** 1년 활동 소개
- **모집:** 모집 기간에 맞춰 바뀌는 공고와 자주 묻는 질문
- **관리자:** 후기, 프로젝트, 활동, 모집 공고, 사이트 설정 관리 (허용된 계정만 접근)

## 기술 스택

| 구분 | 사용 기술 |
|---|---|
| 프레임워크 | Next.js 16 (App Router), React 19, TypeScript |
| 데이터 | Supabase (PostgreSQL, Auth, Storage) |
| 스타일 | Tailwind CSS 4, Framer Motion |
| 3D | Three.js (React Three Fiber) |
| 테스트·배포 | Vitest, GitHub Actions, Vercel |

## 시작하기

Node.js 22가 필요합니다.

```bash
git clone https://github.com/sm-solux/smsolux-next.git
cd smsolux-next
npm install
```

실행에 필요한 환경 변수는 운영진에게 받아 프로젝트 루트의 `.env.local`에 넣습니다. 이 파일은 커밋하지 않습니다.

```bash
npm run dev
```

<http://localhost:3000>에서 확인합니다.

## 검사

```bash
npm run verify      # 타입 검사 → 린트 → 테스트 → 빌드
npm run verify:ui   # 화면 검사 (개발 서버를 띄운 상태에서 실행)
```

push와 PR마다 GitHub Actions에서도 같은 검사를 돌립니다.

## 폴더 구조

```
middleware.ts          # 관리자 경로 접근 확인
scripts/               # 화면 검사 스크립트
supabase/migrations/   # DB·Storage 변경 기록
src/
├── app/               # 페이지, 관리자 화면, 서버 액션
├── components/        # 화면 컴포넌트
├── lib/               # 데이터 조회, 인증, 공통 설정
├── types/             # 타입
└── utils/             # 날짜·데이터 변환
```

---

Made with 💙 by SOLUX
