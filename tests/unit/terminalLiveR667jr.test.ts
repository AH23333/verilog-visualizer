import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667jr：终端状态实时播报', () => {
  it('合并推送/退出/首次连接均 status，启用钮 busy；新词条在册', () => {
    const s = src();
    expect(s).toContain('data-workbench-terminal-merged role="status" aria-live="polite"');
    expect(s).toContain('data-workbench-terminal-exited role="status" aria-live="polite"');
    expect(s).toContain('data-workbench-terminal-booting role="status" aria-live="polite"');
    expect(s).toContain('aria-busy={enabling}');
    expect(en()).toContain("'正在连接终端…'");
  });
});
