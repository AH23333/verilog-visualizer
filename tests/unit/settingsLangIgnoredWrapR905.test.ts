import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R905 未识别语言长串把设置面板撑出横向滚动', () => {
  it('set-lang-ignored 允许任意断行并参与收缩', () => {
    const s = source();
    expect(s).toContain('data-testid="set-lang-ignored" role="alert" style={{ minWidth: 0, color: \'var(--vscode-errorForeground, #f88)\', paddingLeft: 8, overflowWrap: \'anywhere\' }}');
  });
});
