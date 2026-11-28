/**
 * R593／#31 「居中靠移、宽度却按半条父宽算」这一族横幅的尺。
 *
 * 病形：`left: '50%'` ＋ `transform: 'translateX(-50%)'` ＝ **偏移法居中**，而绝对定位盒的
 * shrink-to-fit 可用宽＝「从 `left` 那道线到包含块右缘」＝父宽的一半 ⇒ 内容（一行 CJK 长句＋一颗钮）
 * 被挤到 min-content＝**一字一行**，同一句里的 `maxWidth` 帽根本吃不到。
 *
 * 真窗定案（`.tmpbuild/r593-probe.log`，`data-sb-doc-empty-guide`）：
 *   1920 ⇒ 父 1012（半宽 506 > 内容 max-content 468＝看不出来）：盒 [860,163,468,31]、文字列 377×17、钮 36×17；
 *   480  ⇒ 父 203（半宽 101）：盒 [328,293,**102,300**]、文字列 35×**286**（＝21 行一字一行）、钮 **12×50**（「知道了」自己竖排）。
 *
 * 修法＝盒宽交给内容、居中改 `left:0;right:0;width:'fit-content';margin:'0 auto'`（可用宽＝整条父宽，
 * `maxWidth` 帽重新吃得到），行内与文字争位的钮钉 `flexShrink:0`。
 *
 * ⚠ 全仓闸只扫这五档＝这一族的家（⛔ 把范围铺到整个 `src`：那会因别人未提交的改动红在我头上，
 *   归「名册闸」那颗欠账一起立，见本批台账「仍开着」）。
 * ⛔ 写成 `.tsx`（`vitest.config.ts:20` 的 include 只列 `*.test.ts`/`*.test.mjs`）。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const FILES = {
  sandbox: 'src/components/SandboxCanvas.tsx',
  canvasApp: 'src/canvas/CanvasApp.tsx',
  canvas: 'src/components/Canvas.tsx',
  doc: 'src/doc/DocApp.tsx',
  ide: 'src/app/ide.css',
};
const src = (key: keyof typeof FILES) => readFileSync(resolve(ROOT, FILES[key]), 'utf8');

/** 八颗站点＝这一族的家（三处说明：名字、锚、住哪档）。 */
const sites: Array<[keyof typeof FILES, string, string]> = [
  ['sandbox', 'data-sb-doc-empty-guide', '空画布引导（＝本批真窗量到的那颗）'],
  ['sandbox', 'data-sb-cycle-warn', '部件循环依赖横幅'],
  ['sandbox', 'data-sb-bind-hard', '找不到部件的红条'],
  ['sandbox', 'data-sb-bind-audit', '同名兜底未录入的蓝条'],
  ['canvasApp', 'data-canvas-notice', '画布轻量提示条'],
  ['canvasApp', 'data-legacy-bar', '旧档迁移条'],
  ['doc', 'data-doc-error-stack', '文档模式三张错误脸的纵排容器'],
];

/** 剥掉注释（行注释／块注释／JSX 注释），⛔ 把我自己写在注释里的病形字面当活码。 */
const decomment = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/(^|[^:])\/\/[^\n']*/g, '$1');

/** 归一化：去空格＋去引号 ⇒ `width: 'fit-content'` 与 cssText 里的 `width:fit-content` 同一把尺。 */
const norm = (s: string) => s.replace(/\s+/g, '').replace(/["']/g, '');

/** 病形探测：同一处（同一行起 260 字符内）既有 `left:50%` 又有 `translateX(-50%)`。 */
function findOffsetCenters(text: string): Array<{ at: number; snip: string }> {
  const out: Array<{ at: number; snip: string }> = [];
  const t = norm(text);
  let i = -1;
  while ((i = t.indexOf('left:50%', i + 1)) >= 0) {
    const win = t.slice(i, i + 260);
    if (win.includes('translateX(-50%)')) out.push({ at: i, snip: win.slice(0, 200) });
  }
  return out;
}

describe('R593 A) 病形回潮闸（活码里⛔ 再出现偏移法居中，除非同处写了定宽）', () => {
  it('四档 ts/tsx 的活码里一颗病形都不留（注释里允许写病形字面＝本文件的说明）', () => {
    for (const key of ['sandbox', 'canvasApp', 'canvas', 'doc'] as const) {
      const live = decomment(src(key));
      const hits = findOffsetCenters(live);
      expect(hits.map((h) => h.snip.slice(0, 90)), `${FILES[key]} 仍有偏移法居中`).toEqual([]);
    }
  });

  it('ide.css 的 `.vv-palette` 是合法例外（同条规则写了 `width: 600px`＝⛔ shrink-to-fit），⛔ 新增别的', () => {
    const live = decomment(src('ide'));
    const hits = findOffsetCenters(live);
    // 每条 CSS 命中必须在同一规则块内带数字宽度，否则＝回潮。
    for (const h of hits) {
      expect(h.snip, 'CSS 侧偏移法居中必须有定宽').toMatch(/width:\d+px|width:min\(/);
    }
    expect(hits.length).toBe(1);   // 只有那颗命令面板
  });

  it('这颗闸自己⛔ 空转：病形字面喂进来必被抓（⛔ 把「查不到」当「修好了」）', () => {
    const sick = `<div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', maxWidth: '70%' }}><span>x</span></div>`;
    expect(findOffsetCenters(norm(sick)).length).toBe(1);
    const ok = `<div style={{ position: 'absolute', top: 8, left: 0, right: 0, width: 'fit-content', margin: '0 auto', maxWidth: 'calc(100% - 24px)' }}><span>x</span></div>`;
    expect(findOffsetCenters(ok).length).toBe(0);
    // 定宽豁免也要真认（`.vv-palette` 那种形）。
    expect(findOffsetCenters(`.p{position:fixed;left:50%;transform:translateX(-50%);width:600px}`).length).toBe(1);
  });
});

describe('R593 B) 八颗站点逐颗钉：改成 fit-content 居中（⛔ 只修被我量到的那颗）', () => {
  for (const [key, anchor, name] of sites) {
    it(`${name}（${anchor}）＝left/right 归零＋fit-content＋margin auto`, () => {
      const live = norm(decomment(src(key)));
      const at = live.indexOf(norm(anchor));
      expect(at, `${anchor} 不在册`).toBeGreaterThan(-1);
      const block = live.slice(at, at + 420);
      expect(block, `${anchor} 该带 left:0`).toContain('left:0');
      expect(block, `${anchor} 该带 right:0（可用宽交回整条父宽）`).toContain('right:0');
      expect(block, `${anchor} 该用 fit-content 把宽度交给内容`).toContain('width:fit-content');
      expect(block, `${anchor} 居中该靠 margin auto`).toContain('margin:0auto');
    });
  }

  it('构建横幅（Canvas.tsx 的 cssText，同族但写法是字符串）也换了形', () => {
    const live = decomment(src('canvas'));
    const at = live.indexOf('data-vv-build-banner');
    expect(at, '构建横幅锚不在册').toBeGreaterThan(-1);
    const block = norm(live.slice(at, at + 700));
    expect(block).toContain('left:0;right:0;width:fit-content;margin:0auto');
  });

  it('与文字争位的四颗钮全部 flexShrink:0（⛔ 钮自己被挤成一字一列＝真窗量到过 12×50）', () => {
    const guide = src('sandbox');
    const gAt = guide.indexOf('data-sb-doc-empty-guide');
    expect(guide.slice(gAt, gAt + 1200), '引导里「知道了」钮该不缩').toMatch(/data-sb-doc-empty-guide-dismiss\s+style=\{\{[^}]*flexShrink:\s*0/);
    const audit = guide.slice(guide.indexOf('data-doc-fix-all'), guide.indexOf('data-doc-fix-all') + 460);
    expect(audit, '「写全配置」钮该不缩').toContain('flexShrink: 0');
    const app = decomment(src('canvasApp'));
    const barAt = app.indexOf('data-legacy-bar');
    const bar = app.slice(barAt, app.indexOf('</div>', barAt));
    expect(bar.match(/flexShrink:\s*0/g)?.length, '迁移条两颗钮都该不缩').toBe(2);
    expect(bar, '迁移条该重新吃到 maxWidth 帽').toContain('maxWidth');
  });
});

describe('R593 C) 形状不变量（⛔ 借修病形顺手改产品形状）', () => {
  it('帽那颗还是原来那颗（引导 24px 内缩、横幅 70%/84%/86%＝一字未动）', () => {
    const guide = src('sandbox');
    const block = guide.slice(guide.indexOf('data-sb-doc-empty-guide'), guide.indexOf('data-sb-doc-empty-guide') + 900);
    expect(block).toContain("maxWidth: 'calc(100% - 24px)'");
    expect(block, 'zIndex 那颗⛔ 被我顺手挪（R523 的互遮账就靠它）').toContain('zIndex: 25');
    expect(src('sandbox'), '循环依赖横幅的 84% 帽⛔ 动').toContain("maxWidth: '84%'");
    expect(decomment(src('canvasApp')), '画布提示条的 70% 帽⛔ 动').toContain("maxWidth: '70%'");
    expect(src('doc').slice(src('doc').indexOf('data-doc-error-stack'), src('doc').indexOf('data-doc-error-stack') + 320), '错误脸栈的 86% 帽⛔ 动').toContain("maxWidth: '86%'");
  });

  it('纵向堆叠与锚名一颗未换（`data-` 钩子＝活闸与各批台账的认脸依据）', () => {
    for (const [key, anchor] of sites) {
      expect(src(key), `${anchor} 被改名＝⛔ 后续批次与活闸认不到`).toContain(anchor);
    }
    const doc = src('doc');
    expect(doc.slice(doc.indexOf('data-doc-error-stack'), doc.indexOf('data-doc-error-stack') + 320), '纵排容器⛔ 被换成横排').toContain("flexDirection: 'column'");
  });
});
