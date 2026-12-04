import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R767：画布空面/编译/失败标题进入 live region', () => {
  it('「正在编译…（暂显上一份电路）」等状态被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('className="text-base font-medium" role="status" aria-live="polite"');
  });
});
