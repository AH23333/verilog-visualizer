import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lf：沙盒文件行把多选进可访问树', () => {
  it('aria-pressed 跟 selectedIds 走，视觉高亮不再独占', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');
    expect(s).toContain('aria-pressed={selected}');
    expect(s).toContain('const selected = selectedIds.has(f.id);');
  });
});
