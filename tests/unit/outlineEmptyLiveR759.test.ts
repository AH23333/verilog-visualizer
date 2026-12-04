import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R759：大纲三种空态进入 live region', () => {
  it('未开文件/非 Verilog/无 module 三处都带 role=status', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/OutlineView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/ide-outline-empty" data-workbench-outline-empty role="status"/g) ?? []).length).toBe(3);
  });
});
