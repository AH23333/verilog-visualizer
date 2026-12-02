/**
 * R667h（c30）：通知中心叠层避让＋视口闸——三罪三修。
 *  ① 吐司栈 z=41000 压在中心（950）上：新通知到达时吐司盖住中心行（实测重叠 201px）；
 *  ② 中心 max-height 固定 320＋bottom 26：矮窗顶出屏幕（实测 top=-130，标题/清除钮全在屏外）；
 *  ③ 点吐司被点外关误判：吐司在中心树外 ⇒ 关吐司连坐关中心，焦点还掉 BODY。
 * 修形：中心在＝吐司栈让到中心上沿（ResizeObserver 量高写 --vv-notice-center-h）、右缘对齐；
 *      矮窗媒体查询收吐司；中心 max-height 夹到 calc(100vh - 60px)；点吐司豁免点外关＋焦点
 *      掉 BODY 时还面板。
 * 尺法：CSS/组件源码钉（node 无 jsdom）＋桌面 CDP 幕验（见 c30-progress.md）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667h ①：通知中心视口闸（CSS）', () => {
  const css = read('src/app/ide.css');

  it('max-height 夹到视口（矮窗⛔ 顶出屏幕）', () => {
    expect(css).toMatch(/\.ide-notice-center\s*\{[^}]*max-height:\s*min\(320px,\s*calc\(100vh - 60px\)\)/s);
  });

  it('中心在＝吐司让到中心上沿（量高变量＋右缘对齐）', () => {
    expect(css).toMatch(/body\[data-vv-notice-center-open\]\s*\[data-vv-notice-stack\]\s*\{[^}]*right:\s*0\s*!important/s);
    expect(css).toMatch(/body\[data-vv-notice-center-open\]\s*\[data-vv-notice-stack\]\s*\{[^}]*bottom:\s*calc\(26px \+ var\(--vv-notice-center-h, 0px\) \+ 8px\)\s*!important/s);
  });

  it('矮窗（<560px）中心在＝收吐司（两面放不下，⛔ 叠）', () => {
    expect(css).toMatch(/@media\s*\(max-height:\s*560px\)\s*\{\s*body\[data-vv-notice-center-open\]\s*\[data-vv-notice-stack\]\s*\{\s*display:\s*none\s*!important;\s*\}\s*\}/s);
  });
});

describe('R667h ②：StatusBell 量高接线', () => {
  const sb = read('src/app/StatusBar.tsx');

  it('开盖挂 body 旗标＋量面板高写变量；收单摘旗标/变量', () => {
    expect(sb).toContain("document.body.setAttribute('data-vv-notice-center-open', '')");
    expect(sb).toContain("document.body.style.setProperty('--vv-notice-center-h', `${h}px`)");
    expect(sb).toContain('new ResizeObserver(syncStackGap)');
    expect(sb).toContain('ro.observe(panelRef.current)');
    expect(sb).toContain("document.body.removeAttribute('data-vv-notice-center-open')");
    expect(sb).toContain("document.body.style.removeProperty('--vv-notice-center-h')");
    expect(sb).toContain('ro?.disconnect()');
  });
});

describe('R667h ③：点吐司不连坐关中心', () => {
  const sb = read('src/app/StatusBar.tsx');

  it('吐司 target 是豁免面：只收吐司，中心照开', () => {
    expect(sb).toContain("if (target?.closest?.('[data-vv-notice]')) {");
    expect(sb, '点吐司后焦点掉 BODY＝还面板（动作自己抢了焦点＝不抢）').toContain('if (document.activeElement === document.body) panelRef.current?.focus();');
    expect(sb, '吐司分支必须 return，⛔ 落到点外关').toMatch(/if \(target\?\.closest\?\.\('\[data-vv-notice\]'\)\) \{[\s\S]*?return;\s*\}/);
  });
});
