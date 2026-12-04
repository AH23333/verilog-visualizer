import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R728：状态机转移表按钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('关闭/添加/删除三颗不再用 1–2px 竖内边距压成小目标', () => {
    const s = src();
    expect(s).not.toContain("padding: '1px 8px'");
    expect(s).not.toContain("padding: '2px 8px'");
    expect(s).not.toContain("padding: '1px 7px'");
    expect(s).toContain('minHeight: 24, minWidth: 24');
    expect(s).toContain('minHeight: 24, padding');
  });

  it('底部取消/应用也不低于 24px', () => {
    const s = src();
    expect(s).toContain("data-fsm-cancel=\"\" onClick={onClose}\n            style={{ minHeight: 24");
    expect(s).toContain("data-fsm-apply=\"\" onClick={apply}\n            style={{ minHeight: 24");
  });
});
