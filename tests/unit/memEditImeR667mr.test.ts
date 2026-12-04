import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mr：存储器单元格编辑让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8');

  it('编辑框在 Enter/Escape 前先判组合态', () => {
    const handler = src.slice(src.indexOf('data-mem-input'), src.indexOf('data-mem-edit={addr}'));
    expect(handler).toContain('if (imeComposing(e.nativeEvent)) return;');
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf("e.key === 'Enter'"));
  });
});
