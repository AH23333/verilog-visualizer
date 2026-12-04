import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R820：标题栏菜单项补快捷键语义', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('accelerator 不只画在右侧，也进 aria-keyshortcuts', () => {
    expect(s()).toContain('aria-keyshortcuts={toAriaShortcut(entry.accelerator)}');
    expect(s()).toContain('{entry.accelerator ? <span className="tb-menu-accel">{entry.accelerator}</span> : null}');
  });
});
