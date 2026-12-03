import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667ft：模型不可达提示压成一行', () => {
  it('事件原文过 errorText(240)，空消息不冒充原因', () => {
    const s = src();
    expect(s).toContain("setModelErr(d.event.message ? errorText(d.event.message, 240) : '')");
    expect(s).not.toContain('setModelErr(d.event.message ?? \'\')');
  });
});
