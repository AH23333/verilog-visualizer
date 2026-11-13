/**
 * 发布闸：防「.vsix 静默装进过期前端」。
 *
 * 事故形状（2026-11-13 实跑取证）：extension/package.json 的 `package` 原本只有
 *   esbuild --production && vsce package，不含 webview:sync；而 extension/webview/ 是独立
 * 维护的产物。结果直接跑单包命令时，dist 已是 11-13（main-DXvE2tLS.js），webview 还停在
 * 11-07（main-B1GvtJy-.js），vsce 照常打出一个「看着成功、前端旧 6 天」的 .vsix 且不报错。
 *
 * 本档三条腿：
 *  ① 静态钉：package 脚本前置 `sync-webview.js --verify` 且排在 vsce 之前；
 *  ② 静态钉：sync-webview 不再整目录 rmSync、.vscodeignore 排除漏网的测试产物；
 *  ③ 真跑：parityIssue / syncWebview 拿临时目录做变异自证（⛔ 只靠源码正则糊过去）。
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const { parityIssue, localRefs, syncWebview } = require('../../extension/sync-webview.js');

const HTML = (main) => `<!doctype html><html><head>` +
  `<link rel="icon" type="image/png" href="./favicon.png" />` +
  `<script src="./digitaljs.js"></script>` +
  `<script type="module" src="./${main}"></script>` +
  `</head><body><div id="root"></div></body></html>`;

/** 造一对 src/dst 目录。不删临时目录：本机回收站 shim 会拦 rmSync，tmpdir 由系统清理。 */
function fixture({ srcHtml, dstHtml, assets = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vv-parity-'));
  const src = join(root, 'dist');
  const dst = join(root, 'webview');
  mkdirSync(src, { recursive: true });
  mkdirSync(dst, { recursive: true });
  if (srcHtml !== undefined) writeFileSync(join(src, 'index.html'), srcHtml);
  if (dstHtml !== undefined) writeFileSync(join(dst, 'index.html'), dstHtml);
  if (assets) {
    for (const rel of ['favicon.png', 'digitaljs.js', 'assets/main-NEW.js', 'assets/main-OLD.js']) {
      const inDst = join(dst, rel);
      mkdirSync(dirname(inDst), { recursive: true });
      writeFileSync(inDst, rel);
      const inSrc = join(src, rel);
      mkdirSync(dirname(inSrc), { recursive: true });
      writeFileSync(inSrc, rel);
    }
  }
  return { root, src, dst };
}

describe('发布闸 · vsix 前端一致性（静默旧前端包防线）', () => {
  it('extension 的 package 脚本前置 verify，且排在 vsce package 之前', () => {
    const ext = JSON.parse(read('extension/package.json'));
    const cmd = ext.scripts?.package ?? '';
    expect(cmd.length, 'package 脚本读空＝名册里那颗命令改名了').toBeGreaterThan(0);
    const iv = cmd.indexOf('sync-webview.js --verify');
    const ivs = cmd.indexOf('vsce package');
    expect(iv, 'package 脚本没有 verify 前置＝单包命令又能把过期 webview 静默打进 vsix').toBeGreaterThanOrEqual(0);
    expect(ivs, 'package 脚本里找不到 vsce package').toBeGreaterThanOrEqual(0);
    expect(iv, 'verify 排在 vsce 之后＝包都打完了才查，等于没查').toBeLessThan(ivs);
  });

  it('sync-webview ⛔ 整目录 rmSync（受限环境会抛错、且失败被管道吞掉就产旧包）', () => {
    const js = read('extension/sync-webview.js');
    // 只咬真调用（fs.rmSync(...)），⛔ 把注释里描述旧版的文字也当成罪证。
    expect(js).not.toMatch(/fs\.rmSync\s*\(/);
    expect(js, '逐文件 copyFileSync 的同步主体在场').toContain('copyFileSync');
    expect(js, '--verify 分支在场').toContain('--verify');
  });

  it('.vscodeignore 排掉漏网的 soakLifecycle.cjs（同族三颗一直在册）', () => {
    const lines = read('extension/.vscodeignore').split(/\r?\n/).map((l) => l.trim());
    for (const name of ['dist/journeySuite.cjs', 'dist/soakSuite.cjs', 'dist/test-real.cjs', 'dist/soakLifecycle.cjs']) {
      expect(lines, `缺 ${name}＝656KB 测试套件会进 vsix`).toContain(name);
    }
  });

  it('parityIssue：入口逐字相同且引用资源在场 → null', () => {
    const f = fixture({ srcHtml: HTML('assets/main-NEW.js'), dstHtml: HTML('assets/main-NEW.js') });
    expect(parityIssue(f.src, f.dst)).toBe(null);
  });

  it('parityIssue：入口不同 → 说破两边入口名（变异自证：摘掉判据就抓不到旧前端）', () => {
    const f = fixture({ srcHtml: HTML('assets/main-NEW.js'), dstHtml: HTML('assets/main-OLD.js') });
    const issue = parityIssue(f.src, f.dst);
    expect(issue).toBeTruthy();
    expect(issue, '错误里得让用户看见新旧两颗入口名，否则不知该跑哪条命令').toContain('main-NEW.js');
    expect(issue).toContain('main-OLD.js');
    expect(issue, '得给可执行的修法').toContain('webview:sync');
  });

  it('parityIssue：HTML 相同但引用资源缺 → 报错（防「只同步了 index.html」）', () => {
    const f = fixture({ srcHtml: HTML('assets/main-NEW.js'), dstHtml: HTML('assets/main-NEW.js') });
    // 摘掉一颗被引用的资源＝变异臂
    const { unlinkSync } = require('node:fs');
    unlinkSync(join(f.dst, 'digitaljs.js'));
    const issue = parityIssue(f.src, f.dst);
    expect(issue).toContain('digitaljs.js');
  });

  it('parityIssue：缺 dist 或缺 webview 入口各说各话（⛔ 一句通用话糊两档）', () => {
    const noSrc = fixture({ dstHtml: HTML('assets/main-OLD.js') });
    expect(parityIssue(noSrc.src, noSrc.dst)).toContain('pnpm build');
    const noDst = fixture({ srcHtml: HTML('assets/main-NEW.js') });
    expect(parityIssue(noDst.src, noDst.dst)).toContain('webview:sync');
  });

  it('localRefs：认 ./ 与 / 开头，忽略 https/data/blob 外链', () => {
    const refs = localRefs(
      '<script src="./assets/a.js?v=1"></script><link href="/b.css">' +
      '<script src="https://cdn/x.js"></script><img src="data:image/png;base64,AA"><script src="blob:x">');
    expect(refs).toEqual(['assets/a.js', 'b.css']);
  });

  it('syncWebview 真跑：逐文件覆盖 + 清掉多余旧产物，且不动目录本身', () => {
    const f = fixture({ srcHtml: HTML('assets/main-NEW.js'), dstHtml: HTML('assets/main-OLD.js') });
    // 目标里多一颗 src 没有的旧文件，同步后应被清掉
    const stale = join(f.dst, 'assets', 'gone.js');
    mkdirSync(dirname(stale), { recursive: true });
    writeFileSync(stale, 'stale');
    const r = syncWebview(f.src, f.dst);
    expect(r.copied, '应把 src 里的文件都铺过去').toBeGreaterThan(0);
    expect(existsSync(f.dst), '同步过程⛔ 删目标目录').toBe(true);
    expect(parityIssue(f.src, f.dst), '同步完就该一致').toBe(null);
    expect(r.removed, '多余旧产物被逐文件清掉').toBeGreaterThanOrEqual(1);
  });
});
