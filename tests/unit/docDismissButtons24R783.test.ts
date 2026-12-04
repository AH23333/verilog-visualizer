import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R783：文档警示条「知道了」补 24px 点击地板', () => {
  it('保存失败、策略拒绝、绑定失败三条都有 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/className="plain" style=\{\{ minHeight: 24 \}\}/g) ?? []).length).toBe(3);
  });
});
