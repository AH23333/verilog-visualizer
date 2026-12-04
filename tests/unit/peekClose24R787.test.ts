import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R787：Peek 浮层关闭钮 24px 点击地板', () => {
  it('关闭钮是 24×24 且图标居中', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/PeekOverlay.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("style={{ width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 13 }}");
  });
});
