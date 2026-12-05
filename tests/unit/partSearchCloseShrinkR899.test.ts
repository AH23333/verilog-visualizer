import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R899：部件搜索 280 档关闭钮被标题压成 16×24', () => {
  it('关闭钮 flex:none，24×24 不再参与抬头收缩', () => {
    const s = source();
    expect(s).toContain("flex: 'none', width: 24, height: 24");
  });
});
