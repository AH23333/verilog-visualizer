import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mq：沙盒文件树行内改名让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('文件与文件夹两条行内改名都先判组合态', () => {
    const guards = src.match(/if \(imeComposing\(e\.nativeEvent\)\) return;/g) ?? [];
    expect(guards.length).toBe(2);
  });

  it('组合态守卫在 Enter / Escape 之前', () => {
    const handlers = src.split('onKeyDown={(e) => {').filter((s) => s.includes("e.key === 'Escape'"));
    expect(handlers.length).toBeGreaterThanOrEqual(2);
    for (const h of handlers.slice(0, 2)) {
      expect(h.indexOf('imeComposing')).toBeLessThan(h.indexOf("e.key === 'Enter'"));
    }
  });
});
