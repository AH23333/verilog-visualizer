import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R962：AI 坞压窄 tab 条后仍露出当前文件', () => {
  it('只滚 .dv-tabs-container 自身，把活动 tab 带回可视区', () => {
    const s = src();
    expect(s).toContain("host.querySelector<HTMLElement>('.dv-tabs-container .dv-tab.dv-active-tab')");
    expect(s).toContain("tab?.closest<HTMLElement>('.dv-tabs-container')");
    expect(s, 'tab 比条还宽时左缘对齐，⛔ 右对齐把它推出左边界').toContain('if (tr.width >= sr.width) strip.scrollLeft += tr.left - sr.left;');
    expect(s).toContain('strip.scrollLeft -= sr.left - tr.left');
    expect(s, '不许用 scrollIntoView 带跑整页').toContain('strip.scrollLeft += tr.right - sr.right');
  });

  it('ResizeObserver 管坞开合/窗宽，MutationObserver 管活动 tab 换代', () => {
    const s = src();
    expect(s).toContain('const ro = new ResizeObserver(reveal);');
    expect(s).toContain('const mo = new MutationObserver(reveal);');
  });
});
