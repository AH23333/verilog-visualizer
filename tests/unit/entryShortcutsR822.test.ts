import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R822：标题栏命令中心与状态栏行号补快捷键语义', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('命令中心挂 Control+Shift+P，行号钮挂 Control+G', () => {
    expect(read('src/app/TitleBar.tsx')).toContain('aria-keyshortcuts="Control+Shift+P"');
    expect(read('src/app/StatusBar.tsx')).toContain('aria-label={t(\'转到行（Ctrl+G）\')} aria-keyshortcuts="Control+G"');
  });
});
