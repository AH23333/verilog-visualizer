import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R793：首页角标链接点击面 ≥24px', () => {
  it('badgeStyle 带 minHeight 24 且 flex 居中', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/HomeLink.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("padding: '3px 10px', borderRadius: 6, minHeight: 24, boxSizing: 'border-box',");
    expect(s).toContain("display: 'inline-flex', alignItems: 'center',");
  });
});
