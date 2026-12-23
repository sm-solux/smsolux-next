// 솔룩스 티스토리 프로젝트 글을 projects 레코드 초안(draft.json)으로 바꾸고
// 본문 이미지를 내려받는다. DB는 건드리지 않는다.
//
//   node extract.mjs <글 주소 또는 번호> <출력 폴더>
//   node extract.mjs --list            최근 글 목록 (RSS, 약 10개)
//   node extract.mjs --awards [기수 학기]  최종발표회 수상 발표와 그 학기 프로젝트 글
//                                      (생략하면 가장 최근 발표회)

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BLOG = "https://solux.tistory.com";
const IMAGE_HOST = /(^|\.)(kakaocdn\.net|daumcdn\.net|tistory\.com)$/;
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–",
  hellip: "…", bull: "•", rarr: "→", larr: "←", times: "×",
};

const decode = (text) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name] ?? whole);

const clean = (text) => text.replace(/[\s\u00a0\u200b]+/g, " ").trim();

async function get(url) {
  const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`${url} 응답 ${response.status}`);
  return response;
}

export function postIdOf(input) {
  if (/^\d+$/.test(input)) return input;
  const url = new URL(input);
  const id = url.pathname.match(/^\/(?:m\/)?(\d+)\/?$/)?.[1];
  if (url.hostname !== new URL(BLOG).hostname || !id) {
    throw new Error(`솔룩스 블로그 글 주소가 아닙니다: ${input}`);
  }
  return id;
}

export function parsePost(html, link) {
  const postTitle = clean(
    decode(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? "")
  );
  const start = html.search(/class="[^"]*contents_style/);
  if (!postTitle || start < 0) throw new Error("글 제목이나 본문을 찾지 못했습니다.");
  // 본문 바로 뒤에 공감·공유 버튼과 "다른 글" 목록이 이어진다. 거기서 끊는다.
  const tail = html.slice(start).search(/<div class="(?:container_postbtn|article-footer)/);
  const body = html
    .slice(html.indexOf(">", start) + 1, tail < 0 ? undefined : start + tail)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");

  const images = [];
  const text = decode(
    body
      .replace(/<img\b[^>]*>/gi, (tag) => {
        const src = decode(tag.match(/\ssrc="([^"]+)"/)?.[1] ?? "");
        if (!/^(https?:)?\/\//.test(src)) return "";
        images.push(new URL(src, BLOG).href);
        return `\n[이미지 ${images.length}]\n`;
      })
      .replace(/<(br|\/p|\/h\d|\/li|\/tr|\/div|\/figure|\/figcaption)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .split("\n")
    .map(clean)
    .filter(Boolean)
    .join("\n");

  const warnings = [];
  const head = postTitle.match(/^\[\s*(\d+)\s*기[^\]]*프로젝트[^\]]*\]\s*(.+)$/);
  if (!head) warnings.push("제목이 프로젝트 글 형식이 아닙니다.");

  const generation = head ? Number(head[1]) : null;
  const term = postTitle.match(/[12]\s*학기/)?.[0].replace(/\s/g, "") ?? null;
  const kind = head?.[2].match(/\(\s*([^()]*?)\s*(?:프로젝트)?\s*\)\s*$/)?.[1] ?? "";
  // "팀명 - 프로젝트명 ( 웹 프로젝트 )"
  const names = (head?.[2] ?? "").replace(/\(\s*[^()]*프로젝트\s*\)\s*$/, "").trim();
  const [team, ...rest] = names.split(/\s+[-–—]\s+/);
  const title = rest.join(" - ").trim();
  if (head && !title) warnings.push("제목에서 팀명과 프로젝트명을 나누지 못했습니다.");

  const hasWeb = /웹|web/i.test(kind);
  const hasData = /데이터|data/i.test(kind);
  const category =
    hasWeb && hasData ? "Web&Data"
    : hasData ? "Data"
    : /게임|game/i.test(kind) ? "Game"
    : /앱|app/i.test(kind) ? "App"
    : hasWeb ? "Web"
    : null;

  const desc =
    text.match(/프로젝트\s*(?:한\s*줄\s*)?(?:설명|소개)\s*[:：]\s*(?!\[이미지)(.+)/)?.[1].trim() ?? null;
  // "대상"은 "학생을 대상으로"에도 나오므로 뒤에 "수상"이 붙은 것만 인정한다.
  const award = text.match(/(최우수상|우수상|장려상|대상)\s*수상/)?.[1] ?? "";
  if (!award) warnings.push("award: 글에 수상 문구가 없습니다. awardResults를 보고 판단하세요.");

  const record = {
    generation,
    // 31기 = 2026년. 2학기 글은 이듬해에 올라오기도 해서 게시일로 정하지 않는다.
    year: generation ? generation + 1995 : null,
    term,
    title: title || null,
    team_name: title ? team.trim() : null,
    desc,
    award,
    category,
    stacks: [],
    image: null,
    link,
  };
  for (const key of ["generation", "term", "title", "team_name", "desc", "category"]) {
    if (!record[key]) warnings.push(`${key}: 자동으로 찾지 못했습니다.`);
  }
  return { postTitle, record, warnings, images, text };
}

// 카테고리의 글을 최신순으로 하나씩 돌려준다.
async function* postsIn(generation, kind) {
  const category = encodeURI(`❤ ${generation}기/${generation}기 ${kind}`);
  const seen = new Set();
  for (let page = 1; page <= 5; page += 1) {
    const html = await (await get(`${BLOG}/category/${category}?page=${page}`)).text();
    const ids = [...html.matchAll(/href="\/(\d+)(?:\?[^"]*)?"/g)].map((match) => match[1]);
    const fresh = [...new Set(ids)].filter((id) => !seen.has(id));
    if (!fresh.length) return;
    for (const id of fresh) {
      seen.add(id);
      const link = `${BLOG}/${id}`;
      const post = parsePost(await (await get(link)).text(), link);
      // 사이드바의 다른 기수 글이 섞여 들어올 수 있다.
      if (post.postTitle.replace(/\s/g, "").startsWith(`[${generation}기`)) yield post;
    }
  }
}

// 같은 기수·학기의 최종발표회 글에서 수상팀 발표 부분을 가져온다. 팀명 표기가
// 글마다 달라서(FIVEUS / 파이브어스) 어느 팀인지는 읽는 쪽이 판단한다.
// term을 비우면 그 기수의 가장 최근 발표회를 찾는다.
export async function findAwardResults(generation, term) {
  for await (const post of postsIn(generation, "활동")) {
    const name = post.postTitle.replace(/\s/g, "");
    if (!name.includes("최종발표회") || (term && !name.includes(term))) continue;
    const lines = post.text.split("\n");
    const from = lines.findIndex((line) => /시상|수상/.test(line));
    if (from < 0) continue;
    return {
      generation,
      term: term ?? name.match(/[12]학기/)?.[0] ?? null,
      link: post.record.link,
      postTitle: post.postTitle,
      text: lines.slice(from).join("\n"),
    };
  }
  return null;
}

async function registeredLinks() {
  process.loadEnvFile(
    resolve(dirname(fileURLToPath(import.meta.url)), "../../../../.env.local")
  );
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/projects?select=link`,
    { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } }
  );
  if (!response.ok) throw new Error(`등록 목록 조회 실패 ${response.status}`);
  return new Set((await response.json()).map((row) => row.link?.replace(/\/$/, "")));
}

async function listAwards(generationArg, term) {
  if (generationArg && (!/^\d+기?$/.test(generationArg) || !/^[12]학기$/.test(term ?? ""))) {
    throw new Error("사용법: node extract.mjs --awards [31 1학기]");
  }
  let results = null;
  if (generationArg) {
    results = await findAwardResults(parseInt(generationArg, 10), term);
  } else {
    const home = decodeURIComponent(
      [...(await (await get(`${BLOG}/category`)).text()).matchAll(/href="\/category\/([^"?]+)"/g)]
        .map((match) => match[1]).join("\n")
    );
    const generations = [...new Set([...home.matchAll(/(\d+)기/g)].map((match) => Number(match[1])))]
      .sort((a, b) => b - a);
    for (const generation of generations.slice(0, 2)) {
      results = await findAwardResults(generation, null);
      if (results) break;
    }
  }
  if (!results) throw new Error("최종발표회 글을 찾지 못했습니다.");

  const registered = await registeredLinks();
  const projects = [];
  for await (const { record, postTitle } of postsIn(results.generation, "프로젝트")) {
    if (record.term !== results.term) continue;
    projects.push({
      link: record.link, postTitle, award: record.award, registered: registered.has(record.link),
    });
  }
  console.log(JSON.stringify({ awardResults: results, projects }, null, 2));
}

async function downloadImages(urls, directory) {
  const files = [];
  for (const [index, url] of urls.entries()) {
    const { hostname, protocol } = new URL(url);
    if (protocol !== "https:" || !IMAGE_HOST.test(hostname)) {
      files.push({ number: index + 1, skipped: `허용하지 않은 주소 ${hostname}` });
      continue;
    }
    try {
      const response = await get(url);
      const extension = EXTENSIONS[response.headers.get("content-type")?.split(";")[0]];
      if (!extension) throw new Error("이미지 형식이 아닙니다.");
      const data = Buffer.from(await response.arrayBuffer());
      const file = `${String(index + 1).padStart(2, "0")}.${extension}`;
      await writeFile(join(directory, file), data);
      files.push({ number: index + 1, file, kb: Math.round(data.length / 1024) });
    } catch (error) {
      files.push({ number: index + 1, skipped: error.message });
    }
  }
  return files;
}

async function main([input, outputDir, term]) {
  if (input === "--list") {
    const xml = await (await get(`${BLOG}/rss`)).text();
    for (const item of xml.split("<item>").slice(1)) {
      const pick = (tag) => clean(decode(decode(item.match(new RegExp(`<${tag}>([^<]*)`))?.[1] ?? "")));
      console.log(`${pick("link")}\t${pick("title")}`);
    }
    return;
  }
  if (input === "--awards") {
    await listAwards(outputDir, term);
    return;
  }
  if (!input || !outputDir) {
    throw new Error("사용법: node extract.mjs <글 주소 또는 번호> <출력 폴더>  |  --list  |  --awards [기수 학기]");
  }

  const link = `${BLOG}/${postIdOf(input)}`;
  const post = parsePost(await (await get(link)).text(), link);
  await mkdir(outputDir, { recursive: true });
  const images = await downloadImages(post.images, outputDir);
  // 첫 이미지가 표지다. 기존 등록분도 표지를 썸네일로 쓴다.
  post.record.image = images[0]?.file ?? null;
  if (!post.record.image) post.warnings.push("image: 표지 이미지를 받지 못했습니다.");
  let awardResults = null;
  if (post.record.generation && post.record.term) {
    try {
      awardResults = await findAwardResults(post.record.generation, post.record.term);
      if (!awardResults) post.warnings.push("awardResults: 이 학기의 최종발표회 글을 찾지 못했습니다.");
    } catch (error) {
      post.warnings.push(`awardResults: 최종발표회 글 조회 실패 (${error.message})`);
    }
  }
  await writeFile(join(outputDir, "draft.json"), `${JSON.stringify(post.record, null, 2)}\n`);
  await writeFile(join(outputDir, "post.txt"), `${post.postTitle}\n\n${post.text}\n`);
  console.log(JSON.stringify({ ...post, images, awardResults }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`실패: ${error.message}`);
    process.exitCode = 1;
  });
}
