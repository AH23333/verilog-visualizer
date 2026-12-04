import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R854：通知中心在 320/280 档不再左溢', () => {
  const css = read('src/app/ide.css');
  const status = read('src/app/StatusBar.tsx');

  it('340 硬宽保留，但用视口减 8px 的上限夹住', () => {
    const block = css.match(/\.ide-notice-center \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toContain('width: 340px;');
    expect(block).toContain('max-width: calc(100vw - 8px);');
    expect(block.indexOf('width: 340px;')).toBeLessThan(block.indexOf('max-width: calc(100vw - 8px);'));
  });

  it('面板仍是 body 层 fixed 右停靠，铃铛 controls 与 portal 不变', () => {
    const block = css.match(/\.ide-notice-center \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toContain('position: fixed;');
    expect(block).toContain('right: 0;');
    expect(status).toContain('id="vv-notice-center"');
    expect(status).toContain('data-workbench-notice-center');
    expect(status).toContain('aria-controls={open ? \'vv-notice-center\' : undefined}');
    expect(status).toContain('createPortal');
  });
});
