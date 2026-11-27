/**
 * UI verification harness.
 *
 * Serves the production build and drives it in Microsoft Edge with a fake
 * Tauri backend, so the real application code (import wizard, viewer, export,
 * relink) can be exercised and screenshotted without a packaged window.
 *
 *   node scripts/ui-check.mjs            # headless, writes scripts/ui-shots/*
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");
const shotsDir = path.join(root, "scripts", "ui-shots");
const EDGE_CANDIDATES = [
  process.env.PICTOBOOK_BROWSER,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/microsoft-edge",
  "/usr/bin/google-chrome",
];
const EDGE = EDGE_CANDIDATES.find((candidate) => candidate && fs.existsSync(candidate));
if (!EDGE) {
  console.error("No Chromium-based browser found. Set PICTOBOOK_BROWSER to msedge.exe/chrome.exe.");
  process.exit(2);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let filePath = path.join(distDir, urlPath === "/" ? "index.html" : urlPath);
      if (!filePath.startsWith(distDir)) {
        res.writeHead(403).end();
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, "index.html");
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

/* ------------------------------------------------------------------ *
 * Fake Tauri backend, injected before the app boots.
 * ------------------------------------------------------------------ */
function installFakeBackend() {
  // Deterministic language for the scripted assertions (the app also remembers
  // the user's choice in localStorage).
  try {
    window.localStorage.setItem("ptb-locale", "en");
  } catch {
    // Storage might be unavailable before navigation commits.
  }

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
  const exports = new Map();
  const meta = new Map();
  const listeners = new Map();
  const callbacks = new Map();

  window.__fake = { texts, files, exports, meta, dataDir, dirs };
  window.__nextOpen = null;
  window.__saveIndex = 0;

  const norm = (p) => p.replace(/\//g, "\\").toLowerCase();

  /* --- procedural images ------------------------------------------- */
  const imageCache = new Map();
  const DIGITS = {
    0: ["111", "101", "101", "101", "111"],
    1: ["010", "110", "010", "010", "111"],
    2: ["111", "001", "111", "100", "111"],
    3: ["111", "001", "111", "001", "111"],
    4: ["101", "101", "111", "001", "001"],
    5: ["111", "100", "111", "001", "111"],
    6: ["111", "100", "111", "101", "111"],
    7: ["111", "001", "010", "010", "010"],
    8: ["111", "101", "111", "101", "111"],
    9: ["111", "101", "111", "001", "111"],
  };

  function drawDigits(ctx, text, cx, cy, size, color) {
    const spacing = size * 1.25;
    const totalWidth = text.length * spacing - size * 0.25;
    let x = cx - totalWidth / 2;
    ctx.fillStyle = color;
    for (const char of text) {
      const glyph = DIGITS[char] ?? DIGITS[0];
      const cell = size / 5;
      glyph.forEach((row, rowIndex) => {
        [...row].forEach((bit, colIndex) => {
          if (bit === "1") {
            ctx.fillRect(x + colIndex * cell, cy - size * 0.5 + rowIndex * cell, cell * 0.94, cell * 0.94);
          }
        });
      });
      x += spacing;
    }
  }

  function makePage(label, hue) {
    const canvas = document.createElement("canvas");
    canvas.width = 840;
    canvas.height = 1120;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, `hsl(${hue}, 62%, 90%)`);
    gradient.addColorStop(1, `hsl(${(hue + 28) % 360}, 55%, 66%)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#1c1b1f";
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(90 + i * 120, 120 + ((i * 137) % 780), 46 + (i % 3) * 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.roundRect(120, 300, 600, 460, 40);
    ctx.fill();

    drawDigits(ctx, label, 420, 500, 260, `hsl(${hue}, 55%, 26%)`);

    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.font = "600 34px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`IMG ${label}`, 420, 700);

    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.font = "500 26px 'Segoe UI', sans-serif";
    ctx.fillText("PicToBookDisplay sample page", 420, 1040);
    return canvas;
  }

  function makeSticker() {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 360, 360);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? 160 : 68;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const x = 180 + Math.cos(angle) * radius;
      const y = 180 + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, 0, 360, 360);
    gradient.addColorStop(0, "#ffd45e");
    gradient.addColorStop(1, "#f5933c");
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#8a4b12";
    ctx.stroke();
    return canvas;
  }

  async function imageBytes(name) {
    const key = name.toLowerCase();
    if (imageCache.has(key)) return imageCache.get(key);
    const label = (name.match(/\d+/) ?? ["0"])[0];
    const hue = (Number(label) * 47) % 360;
    const canvas = key.includes("sticker") ? makeSticker() : makePage(label, hue);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    imageCache.set(key, bytes);
    return bytes;
  }

  /* --- seeded files ------------------------------------------------ */
  const seeded = [
    "img1.png",
    "img2.png",
    "img3.png",
    "img10.png",
    "img11.png",
    "img20.png",
    "img21.png",
  ];
  const picsDir = "C:\\Mock\\pics";
  const pickPaths = seeded.map((name) => `${picsDir}\\${name}`);
  pickPaths.forEach((p, index) => {
    meta.set(norm(p), { path: p, name: p.split("\\").pop(), size: 240_000 + index * 1000, modified: 1_700_000_000_000 + (index % 3) * 10_000 + index * 1000 });
  });
  const stickerPath = "C:\\Mock\\pics\\sticker-star.png";
  meta.set(norm(stickerPath), { path: stickerPath, name: "sticker-star.png", size: 40_000, modified: 1_700_000_100_000 });

  // A second folder that deliberately contains a duplicate name, used to test
  // the "ambiguous resource" path of the relink dialog.
  const duplicatePath = "C:\\Mock\\pics2\\img1.png";
  meta.set(norm(duplicatePath), {
    path: duplicatePath,
    name: "img1.png",
    size: 180_000,
    modified: 1_700_000_200_000,
  });

  const folderContents = new Map([
    [norm(picsDir), pickPaths.concat(stickerPath)],
    [norm("C:\\Mock\\pics2"), [duplicatePath]],
  ]);

  /* --- helpers ----------------------------------------------------- */
  function fileInfo(p) {
    const known = meta.get(norm(p));
    if (known) return known;
    return { path: p, name: p.split("\\").pop() ?? p, size: 1024, modified: 1_700_000_000_000 };
  }

  async function ensureFile(p) {
    const key = norm(p);
    if (files.has(key)) return;
    const name = key.split("\\").pop() ?? "image.png";
    files.set(key, await imageBytes(name));
  }

  function underDir(dir, p) {
    const d = norm(dir).replace(/\\+$/, "");
    return norm(p).startsWith(d + "\\");
  }

  const internals = {
    invoke: async (cmd, args) => {
      switch (cmd) {
        case "app_info":
          return dirs;

        case "read_text": {
          return texts.get(norm(args.path)) ?? null;
        }

        case "write_text_atomic": {
          texts.set(norm(args.path), args.contents);
          return null;
        }

        case "read_bytes": {
          await ensureFile(args.path);
          const bytes = files.get(norm(args.path));
          if (!bytes) throw new Error(`missing ${args.path}`);
          return bytes.buffer.slice(0);
        }

        case "write_bytes": {
          files.set(norm(args.path), Uint8Array.from(args.bytes));
          return null;
        }

        case "path_exists": {
          return texts.has(norm(args.path)) || files.has(norm(args.path));
        }

        case "list_subdirs": {
          const prefix = norm(args.path).replace(/\\+$/, "") + "\\";
          const out = new Set();
          for (const key of [...texts.keys(), ...files.keys()]) {
            if (!key.startsWith(prefix)) continue;
            const rest = key.slice(prefix.length);
            const slash = rest.indexOf("\\");
            if (slash > 0) out.add(rest.slice(0, slash));
          }
          return [...out];
        }

        case "list_images_recursive": {
          const contents = folderContents.get(norm(args.root));
          if (!contents) {
            throw new Error(`${args.root} is not a folder`);
          }
          return contents.map((p) => {
            const info = fileInfo(p);
            return { ...info, path: p };
          });
        }

        case "file_infos": {
          return (args.paths ?? []).map((p) => {
            const info = fileInfo(p);
            return { ...info, path: p };
          });
        }

        case "delete_path": {
          const key = norm(args.path);
          for (const map of [texts, files]) {
            for (const existing of [...map.keys()]) {
              if (existing === key || existing.startsWith(key + "\\")) map.delete(existing);
            }
          }
          return null;
        }

        case "export_ptbook": {
          const req = args.req;
          exports.set(norm(req.targetPath), { manifestJson: req.manifestJson, assets: req.assets ?? [] });
          window.__lastExport = req;
          return null;
        }

        case "inspect_ptbook": {
          const record = exports.get(norm(args.path));
          if (!record) throw new Error("archive not found");
          const manifest = JSON.parse(record.manifestJson);
          return {
            manifestJson: record.manifestJson,
            hasAssets: record.assets.length > 0,
            entries: record.assets.map((a) => a.internalPath),
          };
        }

        case "extract_ptbook": {
          const record = exports.get(norm(args.path));
          if (!record) throw new Error("archive not found");
          const extracted = [];
          for (const asset of record.assets) {
            await ensureFile(asset.sourcePath);
            const savedPath = `${args.destDir}\\${asset.internalPath.replace(/\//g, "\\")}`;
            files.set(norm(savedPath), files.get(norm(asset.sourcePath)));
            extracted.push({ internalPath: asset.internalPath, savedPath });
          }
          return {
            manifestJson: record.manifestJson,
            hasAssets: extracted.length > 0,
            assets: extracted,
          };
        }

        case "plugin:dialog|open": {
          const requested = window.__nextOpen ?? null;
          window.__nextOpen = null;
          if (requested?.directory) return requested.directory;
          if (requested?.paths) {
            return args.options?.multiple ? requested.paths : requested.paths[0];
          }
          return null;
        }

        case "plugin:dialog|save": {
          const requested = window.__nextSave ?? null;
          window.__nextSave = null;
          const target = requested?.path ?? `${dataDir}\\exports\\book-${++window.__saveIndex}.ptbook`;
          window.__lastSavePath = target;
          return target;
        }

        case "plugin:dialog|message":
        case "plugin:dialog|confirm":
          return cmd.endsWith("confirm") ? true : null;

        case "plugin:event|listen": {
          const list = listeners.get(args.event) ?? [];
          list.push(args.handler);
          listeners.set(args.event, list);
          return args.handler;
        }

        case "plugin:event|unlisten":
          return null;

        case "plugin:event|emit":
          return null;

        case "plugin:window|set_title":
        case "plugin:window|close":
        case "plugin:window|destroy":
          return null;

        default:
          console.warn("[fake-ipc] unhandled command", cmd, args);
          return null;
      }
    },
  };

  window.__TAURI_INTERNALS__ = {
    invoke: internals.invoke,
    transformCallback: (cb, once = false) => {
      const id = Math.floor(Math.random() * 1e9);
      callbacks.set(id, cb);
      return id;
    },
    unregisterCallback: (id) => callbacks.delete(id),
    runCallback: (id, data) => callbacks.get(id)?.(data),
    callbacks,
    convertFileSrc: (p) => p,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { windowLabel: "main", label: "main" },
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
}

/* ------------------------------------------------------------------ */

const steps = [];
function log(message) {
  const line = `• ${message}`;
  steps.push(line);
  console.log(line);
}

async function main() {
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    throw new Error("dist/index.html is missing - run `npm run build` first");
  }
  fs.mkdirSync(shotsDir, { recursive: true });
  for (const file of fs.readdirSync(shotsDir)) {
    // Only script-generated shots are cleared (01-…, 01b-…, 19c-…, 21-…). Manual
    // captures such as 97-real-dpi.png are left alone.
    if (/^[0-2][0-9][a-z]?-.*\.png$/.test(file)) fs.unlinkSync(path.join(shotsDir, file));
  }

  const { server, port } = await startServer();
  const browser = await chromium.launch({
    executablePath: EDGE,
    headless: true,
    args: ["--force-color-profile=srgb", "--font-render-hinting=none"],
  });
  const context = await browser.newContext({
    viewport: { width: 1500, height: 940 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await page.addInitScript(installFakeBackend);
  page.setDefaultTimeout(12000);

  const shot = async (name) => {
    await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
    log(`screenshot ${name}.png`);
  };

  const watchdog = setTimeout(() => {
    console.error("\nWATCHDOG: harness exceeded 5 minutes");
    process.exit(3);
  }, 300_000);

  let failure = null;

  try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /New book/i }).first().waitFor();
  await page.waitForTimeout(400);
  await shot("01-library-empty");

  /* ---- Chinese locale + 16K paper preset ---- */
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitem", { name: "简体中文" }).click();
  await page.waitForTimeout(500);
  const zhHeading = await page.locator("h1").innerText();
  const zhCards = await page.getByRole("button", { name: /新建书籍/ }).count();
  log(`zh heading: "${zhHeading}", new-book buttons: ${zhCards}`);
  await shot("01b-library-zh");

  await page.getByRole("button", { name: /从图片导入/ }).click();
  const zhDialog = page.getByRole("dialog");
  await zhDialog.waitFor();
  await page.waitForTimeout(400);
  const zhPaper = await zhDialog.locator("select").first().locator("option").allTextContents();
  log(`zh paper sizes: ${zhPaper.join(" | ")}`);
  await shot("01c-wizard-zh-16k");
  await zhDialog.getByRole("button", { name: "取消", exact: true }).click();
  await page.waitForTimeout(400);

  await page.getByRole("button", { name: "语言", exact: true }).click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await page.waitForTimeout(400);
  const enHeading = await page.locator("h1").innerText();
  log(`back to English: "${enHeading}"`);

  /* ---- Import wizard ---- */
  await page.getByRole("button", { name: /From images/i }).click();
  const wizard = page.getByRole("dialog");
  await wizard.waitFor();
  await page.waitForTimeout(500);
  await shot("02-wizard-source-empty");

  await page.evaluate(() => {
    const pics = "C:\\Mock\\pics";
    window.__nextOpen = {
      paths: ["img1.png", "img2.png", "img3.png", "img10.png", "img11.png", "img20.png", "img21.png"].map(
        (n) => `${pics}\\${n}`,
      ),
    };
  });
  await wizard.getByRole("button", { name: "Files", exact: true }).first().click();
  await page.waitForTimeout(600);
  const enPaper = await wizard.locator("select").first().locator("option").allTextContents();
  log(`paper sizes: ${enPaper.join(" | ")}`);
  await shot("03-wizard-source-files");

  await wizard.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForTimeout(300);
  await shot("04-wizard-sort");

  await wizard.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForTimeout(500);
  await shot("05-wizard-preview");

  await wizard.getByRole("button", { name: /^Import \d+ pages?/ }).click();
  await page.waitForSelector("input.title-input");
  await page.waitForTimeout(900);
  await shot("06-editor-spread-1");

  /* ---- 16K paper ---- */
  await page.locator(".panel select").first().selectOption({ label: "16K (185 × 260 mm)" });
  await page.waitForTimeout(700);
  await shot("06b-editor-16k");
  const sixteenK = await page.locator(".panel select").first().inputValue();
  log(`paper size after switch: ${sixteenK}`);

  /* ---- Page turning by drag ---- */
  const book = await page.locator(".book").boundingBox();
  const y = book.y + book.height / 2;
  await page.mouse.move(book.x + book.width * 0.78, y);
  await page.mouse.down();
  await page.mouse.move(book.x + book.width * 0.55, y, { steps: 12 });
  await page.mouse.move(book.x + book.width * 0.3, y, { steps: 12 });
  await page.waitForTimeout(120);
  await shot("07-editor-turning");
  await page.mouse.up();
  await page.waitForTimeout(700);
  await shot("08-editor-spread-2");

  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  await shot("09-editor-keyboard-next");

  /* ---- Stickers ---- */
  await page.getByRole("button", { name: "Stickers", exact: true }).click();
  await page.evaluate(() => {
    window.__nextOpen = { paths: ["C:\\Mock\\pics\\sticker-star.png"] };
  });
  await page.getByRole("button", { name: "Add sticker", exact: true }).click();
  await page.waitForTimeout(900);
  await shot("10-editor-sticker");

  /* ---- Zoom ---- */
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.waitForTimeout(500);
  await shot("11-editor-zoom");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Browse", exact: true }).click();

  /* ---- Back cover ---- */
  await page.keyboard.press("End");
  await page.waitForTimeout(700);
  await shot("12-editor-back-cover");
  await page.keyboard.press("Home");
  await page.waitForTimeout(700);
  await shot("13-editor-front-cover");

  /* ---- Reader ---- */
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await page.waitForTimeout(700);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  await shot("14-reader");
  await page.getByRole("button", { name: "Back to editor" }).click();
  await page.waitForTimeout(500);

  /* ---- Embedded export ---- */
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(500);
  await shot("15-export-dialog");
  await page.getByRole("button", { name: /Save .ptbook/ }).click();
  await page.waitForTimeout(900);
  const embedded = await page.evaluate(() => ({
    path: window.__lastSavePath,
    embedded: window.__lastExport ? JSON.parse(window.__lastExport.manifestJson).embedded : null,
    assets: window.__lastExport?.assets?.length ?? 0,
    leaksPaths: /[A-Za-z]:\\\\/.test(window.__lastExport?.manifestJson ?? ""),
  }));
  log(`embedded export: ${JSON.stringify(embedded)}`);

  /* ---- Export manifest-only ---- */
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("radio", { name: /Manifest only/ }).click();
  await page.getByRole("button", { name: /Save .ptbook/ }).click();
  await page.waitForTimeout(900);
  const linked = await page.evaluate(() => ({
    path: window.__lastSavePath,
    embedded: JSON.parse(window.__lastExport.manifestJson).embedded,
    assets: window.__lastExport.assets.length,
    hasAssetPaths: window.__lastExport.manifestJson.includes("assets/"),
    hasAbsolute: /[A-Za-z]:\\\\/.test(window.__lastExport.manifestJson),
  }));
  log(`linked export: ${JSON.stringify(linked)}`);

  /* ---- Library + import embedded project ---- */
  await page.getByRole("button", { name: "Back to library" }).click();
  await page.waitForTimeout(700);
  await shot("16-library-with-book");

  await page.evaluate((p) => {
    window.__nextOpen = { paths: [p] };
  }, embedded.path);
  await page.getByRole("button", { name: /Import project/ }).click();
  await page.waitForSelector("input.title-input");
  await page.waitForTimeout(900);
  const importedTitle = await page.locator("input.title-input").inputValue();
  log(`imported embedded project: "${importedTitle}"`);
  await shot("17-imported-embedded");

  /* ---- Import linked project -> relink ---- */
  await page.getByRole("button", { name: "Back to library" }).click();
  await page.waitForTimeout(600);
  await page.evaluate((p) => {
    window.__nextOpen = { paths: [p] };
  }, linked.path);
  await page.getByRole("button", { name: /Import project/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(600);
  await shot("18-relink-empty");

  await page.evaluate(() => {
    window.__nextOpen = { directory: "C:\\Mock\\pics" };
  });
  await page.getByRole("button", { name: /Add folder/ }).click();
  await page.waitForTimeout(900);
  await shot("19-relink-linked");

  const relinkReady = await page.getByRole("button", { name: /Import book/ }).isEnabled();
  log(`relink ready: ${relinkReady}`);

  /* ---- Ambiguous duplicate file name ---- */
  await page.evaluate(() => {
    window.__nextOpen = { directory: "C:\\Mock\\pics2" };
  });
  await page.getByRole("button", { name: /Add folder/ }).click();
  await page.waitForTimeout(800);
  const ambiguousRows = await page.locator('li.resource[data-status="ambiguous"]').count();
  const importBlocked = await page.getByRole("button", { name: /Import book/ }).isEnabled();
  log(`ambiguous rows: ${ambiguousRows}, import blocked: ${!importBlocked}`);
  await shot("19b-relink-ambiguous");

  await page.locator('li.resource[data-status="ambiguous"] select').selectOption({ index: 1 });
  await page.waitForTimeout(300);
  await shot("19c-relink-resolved");
  await page.getByRole("button", { name: /Import book/ }).click();
  await page.waitForSelector("input.title-input");
  await page.waitForTimeout(900);
  await shot("20-imported-relinked");

  /* ---- Chinese editor ---- */
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitem", { name: "简体中文" }).click();
  await page.waitForTimeout(600);
  const zhPanel = await page.locator(".panel .group-title").first().innerText();
  const zhIndicator = await page.locator(".indicator").innerText();
  log(`zh editor panel: "${zhPanel}", indicator: "${zhIndicator}"`);
  await shot("21-editor-zh");

  const finalError = await page.evaluate(() => window.__fake.texts.size);
  log(`persisted text files: ${finalError}`);
  log(`console errors: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) console.log(consoleErrors.slice(0, 10).join("\n"));
  } catch (error) {
    failure = error;
    console.error(`\nFAILED: ${error?.message ?? error}`);
    try {
      await page.screenshot({ path: path.join(shotsDir, "99-failure.png") });
    } catch {
      // ignore screenshot failures
    }
    if (consoleErrors.length > 0) {
      console.error("console errors:\n" + consoleErrors.slice(0, 12).join("\n"));
    }
  } finally {
    clearTimeout(watchdog);
    await browser.close().catch(() => undefined);
    server.close();
  }

  console.log("\n=== summary ===");
  console.log(steps.join("\n"));
  process.exit(failure || consoleErrors.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
