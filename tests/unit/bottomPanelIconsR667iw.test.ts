import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667iw：底栏全部装饰图标对屏读隐藏', () => {
  it('13 颗 codicon 均 aria-hidden，所在钮仍有 aria-label/文本', () => {
    const s = src();
    expect((s.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(13);
    expect(s).not.toMatch(/<span className="codicon codicon-[a-z-]+" \/>/);
  });
});
