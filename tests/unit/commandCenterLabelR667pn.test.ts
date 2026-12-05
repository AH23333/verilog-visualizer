import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pn：命令中心可访问名含可见窗题', () => {
  it('aria-label 以可见 windowTitle 开头', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8');
    expect(s).toContain('aria-label={`${windowTitle}，${t(\'命令面板（Ctrl+Shift+P）\')}`}');
    expect(s).toContain('<span className="tb-cc-name" title={windowTitle}>{windowTitle}</span>');
  });
});
