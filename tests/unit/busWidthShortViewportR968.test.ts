import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R968：位宽方案短视口不越出屏', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('对话框面板有视口高度上限并在内部滚动', () => {
    expect(source).toContain("maxHeight: 'calc(100vh - 16px)'");
    expect(source).toContain("overflowY: 'auto'");
  });

  it('遮罩仍居中且不把面板撑出视口', () => {
    expect(source).toContain("display: 'flex', alignItems: 'center', justifyContent: 'center'");
    expect(source).not.toContain("maxHeight: 'none'");
  });
});
