import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lf：沙盒文件行把多选进可访问树', () => {
  it('选中态进可访问名（c573 已摘假 toggle 语义，不再 aria-pressed）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
    expect(s).toContain('const selected = selectedIds.has(f.id);');
    expect(s).toContain('（已选中）');
    expect(s).not.toContain('aria-pressed={selected}');
    expect(readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8')).toContain('\'打开文件「{name}」（已选中）\'');
  });
});
