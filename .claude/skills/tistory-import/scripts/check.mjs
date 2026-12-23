// draft.json의 형식과 중복을 검사한다. 읽기만 하고 DB에는 아무것도 쓰지 않는다.
// 공개용 키만 쓴다. 등록은 관리자 화면에서 사람이 저장 버튼을 눌러서 한다.
//
//   node check.mjs <draft.json>
//
// 필드 규칙은 src/lib/admin-config.ts의 projects 섹션과 같아야 한다.

import { readFile, stat } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const MAX_BYTES = 5 * 1024 * 1024;
const CATEGORIES = ["Web", "App", "Game", "Data", "Web&Data"];
const AWARDS = ["", "대상", "최우수상", "우수상", "장려상"];
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"];
const FIELDS = [
  "generation", "year", "term", "title", "team_name", "desc",
  "award", "category", "stacks", "image", "link",
];

function validate(draft) {
  const problems = [];
  const unknown = Object.keys(draft).filter((key) => !FIELDS.includes(key));
  if (unknown.length) problems.push(`모르는 항목: ${unknown.join(", ")}`);
  for (const key of ["generation", "year"]) {
    if (!Number.isInteger(draft[key])) problems.push(`${key}: 정수여야 합니다.`);
  }
  for (const key of ["title", "team_name", "desc"]) {
    if (typeof draft[key] !== "string" || !draft[key].trim()) problems.push(`${key}: 비어 있습니다.`);
  }
  if (!["1학기", "2학기"].includes(draft.term)) problems.push("term: 1학기 또는 2학기여야 합니다.");
  if (!CATEGORIES.includes(draft.category)) problems.push(`category: ${CATEGORIES.join(" / ")} 중 하나여야 합니다.`);
  if (!AWARDS.includes(draft.award)) problems.push("award: 대상·최우수상·우수상·장려상 또는 빈 문자열이어야 합니다.");
  if (!Array.isArray(draft.stacks) || !draft.stacks.length || draft.stacks.some((item) => typeof item !== "string" || !item.trim())) {
    problems.push("stacks: 기술 이름을 하나 이상 넣어야 합니다.");
  }
  if (!/^https:\/\/solux\.tistory\.com\/\d+$/.test(draft.link ?? "")) problems.push("link: 티스토리 글 주소가 아닙니다.");
  return problems;
}

async function main() {
  const draftPath = process.argv[2];
  if (!draftPath) throw new Error("사용법: node check.mjs <draft.json>");

  const draft = JSON.parse(await readFile(draftPath, "utf8"));
  const problems = validate(draft);

  let imagePath = null;
  if (draft.image) {
    imagePath = resolve(dirname(resolve(draftPath)), draft.image);
    if (!IMAGE_EXTENSIONS.includes(extname(imagePath).toLowerCase())) {
      problems.push("image: JPG, PNG, WebP, GIF, AVIF만 됩니다.");
    }
    if ((await stat(imagePath)).size > MAX_BYTES) problems.push("image: 5MB를 넘습니다.");
  } else {
    problems.push("image: 썸네일 파일 이름이 없습니다.");
  }
  if (problems.length) throw new Error(`초안을 고쳐야 합니다.\n- ${problems.join("\n- ")}`);

  process.loadEnvFile(resolve(ROOT, ".env.local"));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error(".env.local에 Supabase 주소나 공개 키가 없습니다.");
  const response = await fetch(`${url}/rest/v1/projects?select=id,title,link,generation`, {
    headers: { apikey: key },
  });
  if (!response.ok) throw new Error(`기존 목록 조회 실패: ${response.status}`);
  const siblings = await response.json();
  const normalize = (text) => String(text ?? "").replace(/\s/g, "").toLowerCase();
  const duplicate = siblings.find(
    (row) =>
      row.link?.replace(/\/$/, "") === draft.link ||
      (row.generation === draft.generation && normalize(row.title) === normalize(draft.title))
  );
  if (duplicate) throw new Error(`이미 등록된 프로젝트입니다: #${duplicate.id} ${duplicate.title}`);

  console.log(JSON.stringify({ ...draft, stacks: draft.stacks.join(", "), image: imagePath }, null, 2));
  console.log("\n검사 통과. 관리자 화면에 입력할 값입니다.");
}

main().catch((error) => {
  console.error(`실패: ${error.message}`);
  process.exitCode = 1;
});
