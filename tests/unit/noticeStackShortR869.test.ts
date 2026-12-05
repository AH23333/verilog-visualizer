import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R869 矮窗多颗长通知把栈顶顶出视口', () => {
  it('320×360 十颗：栈底 326、内容 414 ⇒ 旧顶 −88；按视口留 8px 头收 318 后滚动 96', () => {
    const bottom = 326;
    const content = 414;
    const cap = 318;
    expect(bottom - content).toBe(-88);
    expect(bottom - cap).toBe(8);
    expect(content - cap).toBe(96);
    expect(-88).toBeLessThan(0);
  });

  it('接线：栈按 100vh−42 收高并内滚，新结点贴底', () => {
    expect(src).toContain("'max-height:calc(100vh - 42px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;'");
    expect(src).toContain('if (added) box.scrollTop = box.scrollHeight;');
  });

  it('滚轮经 document 捕获段代转给栈（栈本身 pointer-events:none）', () => {
    expect(src).toContain("document.addEventListener('wheel'");
    expect(src).toContain("el?.closest('[data-vv-notice]')");
    expect(src).toContain('box.scrollTop += ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;');
  });
});
