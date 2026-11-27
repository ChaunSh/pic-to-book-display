/**
 * Real-data verification: loads the user's actual .ptbook project (66 scans of
 * 5400 x 7670, 18–45 MB each) through the production bundle and measures:
 *   - how the sticker behaves when clicking elsewhere,
 *   - frame pacing during a page turn (cold and warm).
 *
 *   node scripts/perf-real.mjs [path-to-project.json]
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");
const shots = path.join(root, "scripts", "ui-shots");
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".map": "application/json" };

function findProject() {
  const base = path.join(process.env.LOCALAPPDATA ?? "", "PicToBookDisplay", "library", "books");
  if (!fs.existsSync(base)) return null;
  for (const id of fs.readdirSync(base)) {
    const candidate = path.join(base, id, "project.json");
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const projectPath = process.argv[2] ?? findProject();

if (!projectPath || !fs.existsSync(projectPath)) {
  console.error("No project.json found. Pass one explicitly: node scripts/perf-real.mjs <project.json>");
  process.exit(2);
}
const projectJson = fs.readFileSync(projectPath, "utf8");
const project = JSON.parse(projectJson);
const bookId = project.book.id;
const realPaths = new Set();
const addPath = (p) => p && realPaths.add(p.toLowerCase());
addPath(project.book.cover?.image?.localPath);
for (const page of project.book.pages) {
  addPath(page.image?.localPath);
  for (const sticker of page.stickers ?? []) addPath(sticker.image?.localPath);
}
addPath(project.book.backCover?.image?.localPath);
console.log(`project: "${project.book.title}" pages=${project.book.pages.length} files=${realPaths.size}`);

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/file") {
    const target = url.searchParams.get("path");
    if (!target || !fs.existsSync(target)) {
      res.writeHead(404).end();
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      "content-type":
        ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "application/octet-stream",
      "content-length": fs.statSync(target).size,
    });
    fs.createReadStream(target).pipe(res);
    return;
  }
  let p = path.join(distDir, url.pathname === "/" ? "index.html" : url.pathname);
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(distDir, "index.html");
  res.writeHead(200, { "content-type": MIME[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

function seedBackend() {
  const arg = window.__perfSeed;
  const dataDir = "C:\\MockData\\PicToBookDisplay";
  const dirs = {
    dataDir,
    libraryDir: `${dataDir}\\library`,
    booksDir: `${dataDir}\\library\\books`,
    cacheDir: `${dataDir}\\cache`,
    thumbnailsDir: `${dataDir}\\cache\\thumbnails`,
    tempDir: `${dataDir}\\temp`,
    version: "1.0.0",
  };
  const texts = new Map();
  const files = new Map();
  const norm = (p) => p.replace(/\//g, "\\").toLowerCase();
  const real = new Set(arg.realPaths);
  const projectPathKey = `${dataDir}\\library\\books\\${arg.bookId}\\project.json`;

  texts.set(norm(projectPathKey), arg.projectJson);
  texts.set(
    norm(`${dataDir}\\library\\index.json`),
    JSON.stringify({
      schemaVersion: 1,
      books: [
        {
          id: arg.bookId,
          title: arg.title,
          paperSize: arg.paperSize,
          orientation: arg.orientation,
          pageCount: arg.pageCount,
          createdAt: arg.createdAt,
          updatedAt: arg.updatedAt,
        },
      ],
    }),
  );

  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      switch (cmd) {
        case "app_info":
          return dirs;
        case "read_text":
          return texts.get(norm(args.path)) ?? null;
        case "write_text_atomic":
          texts.set(norm(args.path), args.contents);
          return null;
        case "read_bytes": {
          const key = norm(args.path);
          if (files.has(key)) return files.get(key).buffer.slice(0);
          if (real.has(key)) {
            const response = await fetch(`/file?path=${encodeURIComponent(args.path)}`);
            const buffer = await response.arrayBuffer();
            return buffer;
          }
          return new ArrayBuffer(0);
        }
        case "write_bytes":
          files.set(norm(args.path), Uint8Array.from(args.bytes));
          return null;
        case "path_exists": {
          const key = norm(args.path);
          return texts.has(key) || files.has(key) || real.has(key);
        }
        case "list_subdirs":
          return [arg.bookId];
        case "file_infos":
          return (args.paths ?? []).map((p) => ({
            path: p,
            name: p.split("\\").pop(),
            size: 1,
            modified: 1700000000000,
          }));
        case "list_images_recursive":
          return [];
        case "delete_path":
          return null;
        case "plugin:dialog|open":
          return null;
        case "plugin:dialog|save":
          return `${dataDir}\\exports\\book.ptbook`;
        case "plugin:event|listen":
          return args.handler;
        case "plugin:event|unlisten":
          return null;
        case "plugin:window|set_title":
        case "plugin:window|close":
          return null;
        default:
          return null;
      }
    },
    transformCallback: () => 1,
    unregisterCallback: () => undefined,
    runCallback: () => undefined,
    callbacks: new Map(),
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.log("console:", m.text());
});
await page.addInitScript((seed) => {
  window.__perfSeed = seed;
  try {
    window.localStorage.setItem("ptb-locale", "en");
  } catch {}
}, {
  projectJson,
  bookId,
  title: project.book.title,
  paperSize: project.book.paperSize,
  orientation: project.book.orientation,
  pageCount: project.book.pages.length,
  createdAt: project.book.createdAt,
  updatedAt: project.book.updatedAt,
  realPaths: [...realPaths],
});
await page.addInitScript(seedBackend);

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
await page.getByRole("button", { name: new RegExp(project.book.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().waitFor({ timeout: 60000 });

// open the book from the card
await page.getByRole("button", { name: new RegExp(`Open ${project.book.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
await page.waitForSelector("input.title-input", { timeout: 60000 });
await page.waitForTimeout(6000); // first renditions for the cover + rail

// jump to the spread that holds page 7 (odd -> right side of spread 3)
await page.keyboard.press("Home");
await page.waitForTimeout(1500);
for (let i = 0; i < 4; i++) {
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1200);
}
await page.waitForTimeout(4000);
await page.screenshot({ path: path.join(shots, "perf-real-spread.png") });

const describe = async (label) => {
  const info = await page.evaluate(() => {
    const stickers = [...document.querySelectorAll(".sticker")];
    return {
      indicator: document.querySelector(".indicator")?.textContent?.trim(),
      stickers: stickers.map((el) => {
        const img = el.querySelector("img");
        const rect = el.getBoundingClientRect();
        return {
          rect: [Math.round(rect.width), Math.round(rect.height)],
          imgOpacity: img ? getComputedStyle(img).opacity : null,
          loaded: img ? img.classList.contains("loaded") : null,
          natural: img ? img.naturalWidth : null,
          src: img ? (img.getAttribute("src") ?? "").slice(0, 20) : null,
          marker: el.querySelector("img")?.getAttribute("alt"),
        };
      }),
    };
  });
  console.log(`\n[${label}]`, JSON.stringify(info));
  return info;
};

await describe("page 7 with stickers");

// click an empty area of the right page, then verify the stickers are still painted
const right = await page.locator(".page-surface").nth(1).boundingBox();
await page.mouse.click(right.x + 20, right.y + 20);
await page.waitForTimeout(800);
await describe("after clicking elsewhere");
await page.screenshot({ path: path.join(shots, "perf-real-after-click.png") });

const measure = async (label) => {
  const longTasks = page.evaluate(
    () =>
      new Promise((resolve) => {
        if (typeof PerformanceObserver === "undefined") return resolve([]);
        const entries = [];
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) entries.push(Math.round(entry.duration));
        });
        try {
          observer.observe({ type: "longtask" });
        } catch {
          return resolve([]);
        }
        setTimeout(() => {
          observer.disconnect();
          resolve(entries);
        }, 1800);
      }),
  );
  const sampling = page.evaluate(
    () =>
      new Promise((resolve) => {
        const deltas = [];
        let last = performance.now();
        const start = last;
        const step = (now) => {
          deltas.push(now - last);
          last = now;
          if (now - start < 1600) requestAnimationFrame(step);
          else resolve(deltas);
        };
        requestAnimationFrame(step);
      }),
  );
  await page.keyboard.press("ArrowLeft");
  const deltas = (await sampling).slice(1);
  const tasks = await longTasks;
  const sorted = [...deltas].sort((a, b) => a - b);
  const avg = deltas.reduce((s, d) => s + d, 0) / deltas.length;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;
  const fps = 1000 / avg;
  console.log(
    `\n[${label}] frames=${deltas.length} avg=${avg.toFixed(1)}ms (~${fps.toFixed(0)}fps) p95=${p95.toFixed(1)}ms max=${max.toFixed(1)}ms longtasks=[${tasks.join(", ")}]`,
  );
  return { frames: deltas.length, avg, p95, max };
};

await measure("turn 1 (cold)");
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
await measure("turn 2 (warm)");
await page.screenshot({ path: path.join(shots, "perf-real-turning.png") });

await browser.close();
server.close();
