import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R821：沙盒工具条四颗快捷键钮补语义', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('撤销/重做/旋转/保存都挂 aria-keyshortcuts', () => {
    expect(s()).toContain('aria-label={t(\'撤销\')} aria-keyshortcuts="Control+Z"');
    expect(s()).toContain('aria-label={t(\'重做\')} aria-keyshortcuts="Control+Shift+Z"');
    expect(s()).toContain('aria-label={t(\'旋转 90°\')} aria-keyshortcuts="Control+R"');
    expect(s()).toContain('data-testid="save-file" aria-keyshortcuts="Control+S"');
  });
});
