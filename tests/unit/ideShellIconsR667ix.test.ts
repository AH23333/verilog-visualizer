import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667ix：工作台装饰图标全部隐藏', () => {
  it('16 颗 codicon 均 aria-hidden', () => {
    const s = src();
    expect((s.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(16);
    expect(s).not.toMatch(/<span className="codicon codicon-[a-z-]+" \/>/);
  });
});
