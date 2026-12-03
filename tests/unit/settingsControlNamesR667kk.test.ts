import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667kk：设置折叠表控件具名', () => {
  it('布尔/枚举/草稿三类控件都接描述名', () => {
    const s = src();
    expect(s).toContain('aria-label={label}');
    expect(s).toContain('label={desc || k}');
  });
});
