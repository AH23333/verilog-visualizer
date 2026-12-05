import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R978：位宽方案短视口页脚固定', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('面板是纵向 flex，内容区吃剩余高并内滚', () => {
    expect(source).toContain("display: 'flex', flexDirection: 'column', overflow: 'hidden'");
    expect(source).toContain("overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: 18");
  });

  it('取消/应用页脚在滚动区外，带顶线与底色', () => {
    expect(source).toContain("justifyContent: 'flex-end', flex: 'none'");
    expect(source).toContain("padding: '12px 18px', borderTop: '1px solid var(--border-subtle)', background: 'var(--surface)'");
    expect(source).toContain('data-vv-cancel');
    expect(source).toContain('data-vv-ok');
  });
});
