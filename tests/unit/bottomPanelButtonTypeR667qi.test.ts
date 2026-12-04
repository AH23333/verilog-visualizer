import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/BottomPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R667qi 底部面板按钮不默认 submit', () => {
  it('18 颗 button 全带 type', () => {
    const buttons = src.match(/<button[\s\S]*?>/g) ?? [];
    expect(buttons.length).toBe(18);
    for (const tag of buttons) expect(tag, tag).toContain('type="button"');
  });

  it('tab / 普通动作钮都显式 button（无 form 时也不靠默认值）', () => {
    expect(src).toContain('<button type="button" className={\'vv-bp-tab\'');
    expect(src).toContain('<button type="button" className="vv-bp-act"');
  });
});
