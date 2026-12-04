import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667pk：分隔条键盘可调', () => {
  it('侧栏/面板 resizer 都是可聚焦 separator 并接方向键', () => {
    const s = read('src/app/IdeShell.tsx');
    expect(s).toContain('role="separator" aria-orientation="vertical" aria-label={t(\'调整侧栏宽度\')}');
    expect(s).toContain('role="separator" aria-orientation="horizontal" aria-label={t(\'调整面板高度\')}');
    expect(s).toContain('tabIndex={0} onKeyDown={onSideResizeKeyDown}');
    expect(s).toContain('tabIndex={0} onKeyDown={onPanelResizeKeyDown}');
    expect(s).toContain("['ArrowLeft', 'ArrowRight', 'Home', 'End']");
    expect(s).toContain("['ArrowUp', 'ArrowDown', 'Home', 'End']");
  });
});
