import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R779：画布迁移提示与编译取消钮 24px 点击地板', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('「迁移到工作区」与「不再提示」都带 minHeight: 24', () => {
    const src = s();
    expect(src).toMatch(/onClick=\{handleMigrateLegacy\} style=\{\{\s*minHeight: 24,/);
    expect(src).toMatch(/dismissLegacyMigration\(\); setLegacyItems\(\[\]\); \}\} style=\{\{\s*minHeight: 24,/);
  });

  it('编译诊断里的「取消」钮带 minHeight: 24', () => {
    expect(s()).toMatch(/data-workbench-compile-abandon[\s\S]*?style=\{\{[^}]*minHeight: 24/);
  });
});
