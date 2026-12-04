import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R845：底部面板窄宽头不再把动作裁到屏外', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('按面板自身宽度起容器查询，⛔ 看窗口', () => {
    const c = css();
    expect(c).toMatch(/\.vv-bp \{[^}]*container-type: inline-size; container-name: vv-bp;/s);
    expect(c).toContain('@container vv-bp (max-width: 560px)');
  });

  it('窄面板 tab 与动作槽各占一行，动作槽可换行', () => {
    const c = css();
    expect(c).toMatch(/\.vv-bp-head \{ height: auto; flex-wrap: wrap; align-items: stretch; \}/);
    expect(c).toMatch(/\.vv-bp-tabs \{ flex: 1 1 100%; height: 35px; overflow-x: auto; \}/);
    expect(c).toMatch(/\.vv-bp-actions \{[^}]*flex: 1 1 100%;[^}]*flex-wrap: wrap;/s);
    expect(c).toMatch(/\.vv-bp-filter \{ flex: 1 1 auto; min-width: 0; flex-wrap: wrap;/);
    expect(c).toMatch(/\.vv-bp-filter-input \{ width: auto; min-width: 0; flex: 1 1 120px; \}/);
    expect(c).toContain('.vv-bp-actions > .vv-bp-act:first-of-type { margin-left: auto; }');
  });
});
