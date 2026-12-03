import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667aq 设置空态只替当前值区发言', () => {
  it('空态限定当前值，不再冒充整页没有匹配', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain("t('当前值里没有匹配「{q}」的设置。'");
    expect(s).not.toContain("? t('没有匹配「{q}」的设置。'");
  });
});
