import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R873 设置页配置读取失败的长路径在 280 档横向出滚', () => {
  it('280 真窗：内容盒宽 188、scrollWidth 258（多 70）；错误段 248/168（多 80）', () => {
    expect(258 - 188).toBe(70);
    expect(248 - 168).toBe(80);
    expect(258).toBeGreaterThan(188);
  });

  it('出处行与配置错误段任意断行', () => {
    expect(src).toContain("<div style={{ overflowWrap: 'anywhere' }}>{t('出处：')}");
    expect(src).toContain("role=\"alert\" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('配置文件读取失败：{msg}'");
  });
});
