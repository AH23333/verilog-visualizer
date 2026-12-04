import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = () => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

describe('R667tw：侧栏/面板分隔条的键盘焦点环', () => {
  it('两颗 role=separator 都有 focus-visible 可见样式', () => {
    const s = css();
    expect(s).toContain('.ide-side-resizer:focus-visible');
    expect(s).toContain('.ide-panel-resizer:focus-visible');
    const side = s.slice(s.indexOf('.ide-side-resizer:focus-visible'), s.indexOf('.ide-side-resizer:focus-visible') + 200);
    expect(side).toContain('outline: 2px solid var(--ide-accent');
    const panel = s.slice(s.indexOf('.ide-panel-resizer:focus-visible'), s.indexOf('.ide-panel-resizer:focus-visible') + 200);
    expect(panel).toContain('outline: 2px solid var(--ide-accent');
  });
});
