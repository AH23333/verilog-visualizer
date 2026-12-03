import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');

describe('R667ko：设置分类跳转把焦点带进内容', () => {
  it('起跳后焦点落到首个可聚焦控件，全部设置落搜索框', () => {
    const s = src();
    expect(s).toContain(".focus({ preventScroll: true })");
    expect(s).toContain('[data-testid="settings-search"]');
  });
});
