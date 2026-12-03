import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');

describe('R667iy：欢迎页装饰图标全部隐藏', () => {
  it('6 颗 codicon 均 aria-hidden', () => {
    const s = src();
    expect((s.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(s).not.toMatch(/<span className="codicon codicon-[a-z-]+" \/>/);
  });
});
