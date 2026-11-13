/**
 * 反钉：数字引擎（digitaljs.js 2.4MB ＋ yosys.browser.js 6.2MB）⛔ 回首屏 eager 加载。
 *
 * R367 把加载点搬到了 src/lib/globals.ts 的 ensureDigitalJS()/ensureYosys()（用到才注），
 * 但 index.html / doc.html 的 <script> 引用一直没删——8.6MB 同步下载＋解析仍占着首屏关键
 * 路径（用户报障 ③pnpm app 起窗慢 / ⑥打开 .v 慢的常数项）。R456 删之。
 *
 * 光删不够：删了以后扩展壳 webview 的 CSP 下靠动态注入拿引擎，而动态 <script> 不带 nonce
 * 会被 `script-src 'nonce-…'` 拦死，所以 globals.ts 必须把页上现成的 nonce 借过来。
 * 这颗档把「入口不 eager」「消费点有 ensure」「注入带 nonce」三件事一起钉住，防单边回潮。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8');

/** 入口 HTML 里指向引擎的同步 <script src>（外链 CDN 不算，本仓没那种）。 */
const eagerEngineRefs = (html: string): string[] => {
  const out: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*"([^"]+)"[^>]*>/gi)) {
    if (/digitaljs\.js|yosys\.browser\.js/i.test(m[1])) out.push(m[1]);
  }
  return out;
};

describe('R456 · 数字引擎按需化（首屏⛔ eager 8.6MB）', () => {
  it('三个入口 HTML 一律不带 digitaljs/yosys 的同步 script', () => {
    for (const entry of ['index.html', 'doc.html', 'app.html']) {
      const refs = eagerEngineRefs(read(entry));
      expect(refs, `${entry} 又回首屏同步装载 ${refs.join(', ')}＝8.6MB 挡在出图前`).toEqual([]);
    }
  });

  it('删了 eager 就得有人按需注入：三个消费点 + yosys 进口都有 ensure', () => {
    for (const [file, fn] of [
      ['src/components/Canvas.tsx', 'ensureDigitalJS()'],
      ['src/components/SandboxCanvas.tsx', 'ensureDigitalJS()'],
      ['src/canvas/useHostCompile.ts', 'ensureDigitalJS()'],
      ['src/lib/verilog.ts', 'ensureYosys()'],
    ] as const) {
      expect(read(file), `${file} 没调 ${fn}：入口删了就没人把全局装回 window`).toContain(fn);
    }
    expect(read('src/lib/globals.ts')).toContain('export function ensureYosys');
    expect(read('src/lib/globals.ts')).toContain('export function ensureDigitalJS');
  });

  it('动态注入借页上 nonce（扩展壳 CSP script-src 拦无 nonce 的<script>）', () => {
    const js = read('src/lib/globals.ts');
    expect(js).toContain('script[nonce]');
    expect(js).toMatch(/script\.nonce\s*=\s*nonce/);
  });

  it('变异自证：谓词真认得出一颗 eager 引用（⛔ 空跑恒绿）', () => {
    const stale = '<html><head><script src="./digitaljs.js"></script>' +
      '<script src="./yosys/yosys.browser.js"></script></head></html>';
    expect(eagerEngineRefs(stale)).toEqual(['./digitaljs.js', './yosys/yosys.browser.js']);
    expect(eagerEngineRefs('<script src="./assets/main.js"></script>')).toEqual([]);
  });
});
