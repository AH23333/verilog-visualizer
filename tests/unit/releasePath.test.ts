/**
 * R232／#165：发版那条路原本⛔ 跑任何测试——`app:build`＝`tauri build`、`ext:package`＝构建＋vsce，
 * 于是 R227 抓到的那颗「语法坏的桥脚本一路发进包里」即便配了 `node --check` 臂也只在开发态响：
 * 装包那条腿没人踩，测试红不红与出不出货无关。这颗档管四件事：
 * ① 发版命令里**确实在打包之前**跑了测试（顺序，⛔ 只判"串里有没有"）；
 * ② 测试腿⛔ 被自废词掏空（`--passWithNoTests`／`|| true` 那一族）；
 * ③ conf 声明的每一颗打包资源都在场且解析得过——清单-driven：往 resources 里加一颗就自动多量一颗，
 *    ⛔ 靠本档手点名字（旧 ⑤ 那格点的正是两颗名字，第三颗资源进来它照旧绿）；
 * ④ 命令改了而文档念旧串＝同一件事两个说法，所以发版腿的整串必须在 DEVELOPMENT.md 里逐字在场。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `发版射程的文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8');
};
const SCRIPTS: Record<string, string> = JSON.parse(read('package.json')).scripts ?? {};

/** 存在 ∧ 在前——只写 indexOf⩾0 的那半在"整串缺席"时恒真（名册教训：顺序断言要两颗）。 */
const precedes = (cmd: string, a: string, b: string, label: string) => {
  const ia = cmd.indexOf(a);
  const ib = cmd.indexOf(b);
  expect(ia, `${label}⛔ 这条发版命令里（"${a}" 整串缺席）`).toBeGreaterThanOrEqual(0);
  expect(ib, `${label}⛔ 这条发版命令里（"${b}" 整串缺席）`).toBeGreaterThanOrEqual(0);
  expect(ia, `${label}排在 "${b}" 之后＝打包都做完了才测，测的是已进包的那颗`).toBeLessThan(ib);
};

describe('发版射程（R232／#165）：出货那条腿从此自己踩测试', () => {
  const appBuild = SCRIPTS['app:build'] ?? '';
  const extPackage = SCRIPTS['ext:package'] ?? '';

  it('app:build＝两颗测试腿都排在 tauri build 之前（TS 一套・Rust 一套，缺一条就有一半边没人测就出货）', () => {
    expect(appBuild.length, 'app:build 读空＝名册里那颗命令改名了，先改这里再谈射程').toBeGreaterThan(0);
    precedes(appBuild, 'pnpm test', 'tauri build', 'vitest 全量');
    precedes(appBuild, 'cargo test', 'tauri build', 'cargo 测试');
  });

  it('ext:package＝typecheck 与测试排在打包之前（vsix 的 TS 原本只过 esbuild，⛔ 过 tsc）', () => {
    expect(extPackage.length, 'ext:package 读空＝名册里那颗命令改名了').toBeGreaterThan(0);
    precedes(extPackage, 'pnpm test', 'pnpm -C extension package', 'vitest 全量');
    precedes(extPackage, 'typecheck', 'pnpm -C extension package', '扩展壳 tsc');
  });

  it('两条发版命令⛔ 带自废词（把"没测到"写成"测过了"的那几种写法）', () => {
    const SELF_DEFEAT = ['--passWithNoTests', '--no-verify', '|| true', '||:', '--skip', '2>/dev/null'];
    for (const [name, cmd] of [['app:build', appBuild], ['ext:package', extPackage]] as const) {
      const hit = SELF_DEFEAT.filter((w) => cmd.includes(w));
      expect(hit, `${name} 里出现自废词 ${hit.join(' / ')}＝那条测试腿可以无声跳过`).toEqual([]);
    }
    // 正件（现读两条命令一颗禁项都不含＝这颗尺没自证过咬得动）：把一句真自废的命令喂回同一颗谓词，命中颗数钉死。
    const SAMPLE = 'pnpm test --passWithNoTests && cargo test --skip || true && tauri build';
    const sampled = SELF_DEFEAT.filter((w) => SAMPLE.includes(w));
    expect(sampled.length, `词表对一句真自废的命令只命中 ${sampled.length} 颗（现读期望 3：--passWithNoTests/--skip/|| true）＝词表或写法漂了`).toBe(3);
  });

  it('凡 bundle.resources 声明的资源都在场，JS 那一族逐颗 node --check（清单-driven，加一颗自动多量一颗）', () => {
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    const res: Record<string, string> = conf?.bundle?.resources ?? {};
    const list = Object.entries(res);
    // 二进制/License 不是脚本，⛔ 喂 node --check；但必须逐颗在册，新加一颗仍会被下面那颗差集抓出来。
    const NON_JS = new Set([
      '../node_modules/opencode-ai/bin/opencode.exe',
      '../node_modules/opencode-ai/LICENSE',
    ]);
    expect(list.length, 'bundle.resources 读空＝下面那颗循环一颗都不跑，这把尺当场变聋').toBeGreaterThanOrEqual(2);
    let parsed = 0;
    const skipped: string[] = [];
    for (const [src, target] of list) {
      const abs = join(REPO, 'src-tauri', src);
      expect(existsSync(abs), `资源 "${src}" 不在场（装机那一刻才炸那一族）`).toBe(true);
      expect(String(target).length, `资源 "${src}" 缺目标名＝打包时落到哪个路径没人说得出`).toBeGreaterThan(0);
      if (!/\.(cjs|mjs|js)$/.test(src)) { skipped.push(src); continue; }
      const r = spawnSync(process.execPath, ['--check', abs], { encoding: 'utf8' });
      const err = String(r.stderr ?? '').trim().slice(0, 300);
      expect(r.status, `node --check "${src}" 退出码 ${r.status}${err ? `：${err}` : ''}`).toBe(0);
      parsed += 1;
    }
    expect(parsed, 'resources 里没量到任何一颗可解析的脚本＝射程空了（现读的 JS 资产应⛔ 少于 2 颗）').toBeGreaterThanOrEqual(2);
    expect(skipped.filter((src) => !NON_JS.has(src)), `这颗档没为这些非 JS 资源准备判据（要加尺或就地登记射程）：${skipped.join(' / ')}`).toEqual([]);
  });

  it('vsix 的 ignore 名册⛔ 排掉桥镜像与产物树（加一行 mcp/**＝装进 VS Code 的 agent 桥当场没影）', () => {
    const lines = read('extension/.vscodeignore')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));
    expect(lines.length, 'ignore 名册读空＝下面那颗判据一颗都不问，这把尺当场变聋').toBeGreaterThanOrEqual(3);
    const banned = /^(?:extension\/)?(?:mcp|dist)(?:\/\*\*)?$/;
    const hit = lines.filter((l) => !l.startsWith('!') && banned.test(l));
    expect(hit, `打包排除了 ${hit.join(' / ')}＝vsix 里那颗桥/画布产物进不去`).toEqual([]);
    // 正件：读法真认得这档里的条目（src/** 那颗一直在册；它变了就说明上面的行切分失配）
    expect(lines.filter((l) => l === 'src/**').length, 'src/** 那颗排除项不在场＝行切分或档形状变了，先修这颗档').toBe(1);
  });

  it('文档逐字念当前发版腿（改了命令而 DEVELOPMENT.md 念旧串＝同一件事两个说法）', () => {
    const doc = read('docs/DEVELOPMENT.md');
    for (const name of ['app:build', 'ext:package'] as const) {
      const cmd = SCRIPTS[name] ?? '';
      expect(cmd.length, `名册里缺 ${name}`).toBeGreaterThan(0);
      expect(doc.includes(cmd), `docs/DEVELOPMENT.md ⛔ 逐字含 ${name} 的当前值（先把那句改口，再来钉它）`).toBe(true);
    }
  });

  // 桌面那条发版命令的**根 tsc 腿**不写在 package.json 里，而住在 tauri.conf 的 beforeBuildCommand——
  // 今天这颗跨档腿第一次跑就抓到三处 src/+tests/ 的类型错（`pnpm ext:check` 只覆盖 extension/ 那半边，⛔ 看得见它们）。
  // 所以这条钉的是"腿仍然串在那颗配置上"：谁把 beforeBuildCommand 换成 `vite build`（= 摘掉 tsc），当场红。
  it('app:build 的根 tsc 腿有落点（tauri beforeBuildCommand 仍是 pnpm build＝tsc && vite build）', () => {
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    expect(conf?.build?.beforeBuildCommand, 'beforeBuildCommand 不见了＝桌面发版不再跑根构建').toBe('pnpm build');
    expect(SCRIPTS['build'] ?? '', '根 build 那颗腿⛔ 再含 tsc＝桌面那条只剩 vite，类型错没人拦').toContain('tsc');
  });
});
