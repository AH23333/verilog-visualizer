import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nd：QuickInput 输入焦点环', () => {
  const tsx = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('两个 quick input 都挂焦点类，共享样式不再清 outline', () => {
    expect((tsx.match(/className="vv-quick-input"/g) ?? []).length).toBe(2);
    expect(tsx).not.toContain("outline: 'none'");
  });

  it('样式表给出可见焦点环', () => {
    expect(css).toContain('.vv-quick-input:focus-visible');
  });
});
