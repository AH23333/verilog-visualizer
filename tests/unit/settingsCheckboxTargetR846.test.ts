import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R846：设置布尔开关的点击地板抬到 24px', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('两型布尔控件都由 24×24 label 包住原生 checkbox', () => {
    const s = src();
    expect(s.match(/<label style=\{\{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24/g)?.length).toBe(2);
    expect(s.match(/<label[\s\S]*?type="checkbox"[\s\S]*?<\/label>/g)?.length).toBe(2);
    expect(s.match(/type="checkbox"/g)?.length).toBe(2);
    expect(s.match(/margin: 0, accentColor:/g)?.length).toBe(2);
  });
});
