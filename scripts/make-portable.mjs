#!/usr/bin/env node
/**
 * Assemble the portable build.
 *
 * Portable builds keep every byte of state in `<exe dir>\data` instead of
 * `%LOCALAPPDATA%\PicToBookDisplay`. The switch is the presence of
 * `portable.txt` (or the `data` folder) next to the executable, so the very same
 * binary runs in either mode.
 *
 *   node scripts/make-portable.mjs [outputDir]
 *
 * Requires a finished release build (`npx tauri build --no-bundle`).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.join(root, "src-tauri", "target", "release");
const outRoot = path.resolve(process.argv[2] ?? path.join(root, "dist-portable"));
const folderName = "PicToBookDisplay-portable";
const target = path.join(outRoot, folderName);

const exe = path.join(releaseDir, "pictobookdisplay.exe");
const loader = path.join(releaseDir, "WebView2Loader.dll");

for (const [label, file] of [
  ["executable", exe],
  ["WebView2Loader.dll", loader],
]) {
  if (!fs.existsSync(file)) {
    console.error(`missing ${label}: ${file}\nRun "npx tauri build --no-bundle" first.`);
    process.exit(1);
  }
}

fs.mkdirSync(target, { recursive: true });
fs.copyFileSync(exe, path.join(target, "pictobookdisplay.exe"));
fs.copyFileSync(loader, path.join(target, "WebView2Loader.dll"));

// Marker + data folder: either one is enough, both are shipped so the folder is
// obviously portable even to someone browsing it with Explorer.
fs.writeFileSync(
  path.join(target, "portable.txt"),
  [
    "PicToBookDisplay portable mode",
    "",
    "This file (or the data/ folder next to the executable) makes the app keep",
    "every book, thumbnail and setting inside this folder instead of",
    "%LOCALAPPDATA%.",
    "",
    "Remove this file and the data/ folder to go back to the standard location.",
    "",
  ].join("\r\n"),
  "utf8",
);

const dataDir = path.join(target, "data");
fs.mkdirSync(dataDir, { recursive: true });

const readme = `PicToBookDisplay 1.0 — 便携版 / Portable
==========================================

运行 / Run
  双击 pictobookdisplay.exe（WebView2Loader.dll 必须留在同一目录）。
  Double-click pictobookdisplay.exe (WebView2Loader.dll must stay next to it).

数据位置 / Where the data lives
  所有书库、缩略图、缓存和设置都在本目录下的 data\\ 里，不会写入
  %LOCALAPPDATA%。整个文件夹可以复制到 U 盘或其他电脑继续用。

  Everything (library, thumbnails, cache, settings, WebView2 profile) stays in
  data\\ inside this folder — nothing is written to %LOCALAPPDATA%. Copy the whole
  folder to a USB stick and keep working.

把已有书籍搬过来 / Bring your existing books along
  1. 关闭程序。
  2. 把原来的 %LOCALAPPDATA%\\PicToBookDisplay\\library 整个复制到本目录的
     data\\library（覆盖/合并）。
  3. 重新打开程序即可看到原来的书。
  Photo files are referenced by their absolute path, so the source images must
  stay where they are (or be relinked / exported as an embedded .ptbook).

换电脑 / Moving to another machine
  图片是按绝对路径引用的。要在别的电脑上完整打开，先在编辑器里「导出」并勾选
  「嵌入图片」，把 .ptbook 带到新电脑再「导入项目」。
  Page images are linked by absolute path; export an embedded .ptbook to carry a
  book between machines.

重置 / Reset
  删除 data\\ 目录即可清空书库（原图不会被删除）。
  Delete data\\ to reset the library; the original image files are never touched.

系统要求 / Requirements
  Windows 10/11 x64 + Microsoft Edge WebView2 Runtime（Win11 自带）。

If this folder is read-only, the app automatically falls back to
%LOCALAPPDATA% instead of losing your library.
`;
fs.writeFileSync(path.join(target, "README.txt"), readme.replace(/\n/g, "\r\n"), "utf8");

const size = fs.statSync(exe).size + fs.statSync(loader).size;
console.log(`portable folder: ${target}`);
console.log(`  exe + loader: ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log("  data/ is created on first run if missing");
console.log(`\nzip it with:\n  Compress-Archive -Path "${target}" -DestinationPath "${path.join(outRoot, folderName + ".zip")}" -Force`);
