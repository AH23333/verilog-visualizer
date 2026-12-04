import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R762：设置读取失败进入 live region', () => {
  it('读不成/在读提示带 alert/status', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("role={err ? 'alert' : 'status'} aria-live={err ? 'assertive' : 'polite'}");
    expect(s).toContain("t('设置读不成：{msg}'");
  });
});
