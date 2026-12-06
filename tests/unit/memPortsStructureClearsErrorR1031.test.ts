import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1031：增删存储器端口时撤掉失去落点的错误', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('删掉挂错的行时同帧清错', () => {
    expect(src).toContain('if (invalid.startsWith(`[data-memports-${kind}="${i}"]`)) clearError();');
  });

  it('加口只清「至少要有一个读口或写口」这一条', () => {
    expect(src).toContain("if (invalid === '[data-memports-add-rd]') clearError();");
    expect(src).not.toContain('if (invalid) clearError();');
  });

  it('结构变更仍保留原焦点交接臂', () => {
    expect(src).toContain('data-memports-${kind}="${next}"] select');
    expect(src).toContain('data-memports-add-${kind}');
  });
});
