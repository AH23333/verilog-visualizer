import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R723：IO 面板关闭钮回到 24px 点击地板', () => {
  const panel = (): string => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

  it('关闭钮不再用 18px 内联尺寸压过 .icon-btn', () => {
    const s = panel();
    expect(s).toContain('className="icon-btn" data-io-close');
    expect(s).not.toContain('width: 18, height: 18');
  });

  it('.icon-btn 的 24px 地板仍在', () => {
    const s = css();
    expect(s).toContain('--h-control-sm: 24px;');
    expect(s).toContain('width: var(--h-control-sm);');
    expect(s).toContain('height: var(--h-control-sm);');
  });
});
