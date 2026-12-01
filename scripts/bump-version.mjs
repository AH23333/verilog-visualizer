#!/usr/bin/env node
/**
 * 版本号同步（发布线）：桌面壳四处（根 package.json / src-tauri/Cargo.toml / src-tauri/Cargo.lock /
 * src-tauri/tauri.conf.json）必须同升同降——三处此前各自手改，漂移没有任何拦网（versionSync.test.ts
 * 是那把尺，本脚本是那支笔）。lock 腿是 R663 首跑红补上的：rust-gate `cargo check --locked`
 * 拿 Cargo.lock 对账，bump 不写 lock＝必红（首撞实录见 docs/CHANGELOG.md [0.2.0]）。
 *
 * 用法：
 *   node scripts/bump-version.mjs <桌面版本>            # 例：node scripts/bump-version.mjs 0.2.0
 *   node scripts/bump-version.mjs --ext <扩展壳版本>     # 扩展壳独立版本线（VS Code 市场语义）
 *   node scripts/bump-version.mjs 0.2.0 --ext 0.0.3    # 一次两线
 *
 * 改法＝定点替换那一颗 version 字段（⛔ JSON 全量重序列化——换行/数组折行的无意义 diff 会淹没审查）。
 * 本脚本⛔ 动 CHANGELOG（docs/CHANGELOG.md 以 R 批次为主键、extension/CHANGELOG.md 是市场版本线），
 * 跑完照 docs/RELEASE.md 的清单补发布说明。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?$/;

/** 定点替换一颗 version 字段；pattern 必须带捕获组锁定旧值，替换后返回旧版本号。 */
function bumpFile(rel, pattern, next, label) {
  const abs = join(REPO, rel);
  const src = readFileSync(abs, 'utf8');
  const m = src.match(pattern);
  if (!m) throw new Error(`${label}（${rel}）里没找到可替换的 version 字段——文件形状变了，先改脚本`);
  const prev = m[1];
  if (prev === next) return { rel, prev, next, changed: false };
  writeFileSync(abs, src.replace(pattern, m[0].replace(prev, next)));
  return { rel, prev, next, changed: true };
}

/** Cargo.toml：只认 [package] 段内第一颗 `version = "…"`（依赖段的 version 一颗都不许碰）。 */
function bumpCargo(next) {
  const rel = 'src-tauri/Cargo.toml';
  const abs = join(REPO, rel);
  const src = readFileSync(abs, 'utf8');
  const start = src.search(/^\[package\]\s*$/m);
  if (start < 0) throw new Error('Cargo.toml 缺 [package] 段');
  const rest = src.slice(start);
  const endMatch = rest.slice(10).search(/^\[/m);          // 下一颗段头（[build-dependencies] 等）
  const section = endMatch < 0 ? rest : rest.slice(0, 10 + endMatch);
  const vm = section.match(/^version\s*=\s*"([^"]+)"/m);
  if (!vm) throw new Error('Cargo.toml [package] 段里没有 version 行');
  const prev = vm[1];
  if (prev === next) return { rel, prev, next, changed: false };
  writeFileSync(abs, src.replace(vm[0], `version = "${next}"`));
  return { rel, prev, next, changed: true };
}

/** Cargo.lock：只认 `name = "verilog-visualizer"` 包条目内紧随的 version 行（依赖树的 lock 行⛔ 碰——
 *  第三方包的 version 由 cargo 解析生成，bump 只改本包一颗）。缺条目＝文件形状变了，报错交人。 */
function bumpLock(next) {
  const rel = 'src-tauri/Cargo.lock';
  const abs = join(REPO, rel);
  const src = readFileSync(abs, 'utf8');
  const m = src.match(/\[\[package\]\]\r?\nname = "verilog-visualizer"\r?\nversion = "([^"]+)"/);
  if (!m) throw new Error(`${rel} 里没有 verilog-visualizer 包条目——文件形状变了，先跑 cargo 再生成`);
  const prev = m[1];
  if (prev === next) return { rel, prev, next, changed: false };
  writeFileSync(abs, src.replace(m[0], m[0].replace(prev, next)));
  return { rel, prev, next, changed: true };
}

const args = process.argv.slice(2);
const extIdx = args.indexOf('--ext');
const extVersion = extIdx >= 0 ? args[extIdx + 1] : null;
const extValueIdx = extIdx >= 0 ? extIdx + 1 : -1;   // ⛔ 无条件排除 args[0]：无 --ext 时首参就是桌面版本
const desktopVersion = args.find((a, i) => !a.startsWith('--') && i !== extValueIdx) ?? null;

if (!desktopVersion && !extVersion) {
  console.error('用法：node scripts/bump-version.mjs <桌面版本> [--ext <扩展壳版本>]');
  process.exit(1);
}
for (const [name, v] of [['桌面', desktopVersion], ['扩展壳', extVersion]]) {
  if (v && !SEMVER.test(v)) { console.error(`⛔ ${name}版本号 "${v}" 不是 semver（x.y.z，可带 -prerelease）`); process.exit(1); }
}

const results = [];
if (desktopVersion) {
  results.push(bumpFile('package.json', /"version":\s*"([^"]+)"/, desktopVersion, '根 package.json'));
  results.push(bumpCargo(desktopVersion));
  results.push(bumpLock(desktopVersion));
  results.push(bumpFile('src-tauri/tauri.conf.json', /"version":\s*"([^"]+)"/, desktopVersion, 'tauri.conf.json'));
}
if (extVersion) {
  results.push(bumpFile('extension/package.json', /"version":\s*"([^"]+)"/, extVersion, 'extension/package.json'));
}

let dirty = 0;
for (const r of results) {
  console.log(`${r.changed ? '✎' : '＝'} ${r.rel}: ${r.prev}${r.changed ? ` → ${r.next}` : '（已是目标值）'}`);
  if (r.changed) dirty += 1;
}
console.log(dirty ? `\n${dirty} 颗文件已改。下一步照 docs/RELEASE.md：补 CHANGELOG → 跑门禁 → commit → 打 tag。`
                  : '\n所有目标值已在位（no-op）。');
