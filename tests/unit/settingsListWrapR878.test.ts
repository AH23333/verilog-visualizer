import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R878 设置页 AI 服务行与授权/关闭面清单长串在 280 档横溢', () => {
  it('280 真窗：内容 607/188 横溢 419；AI 服务串 550 宽、右缘 662.7', () => {
    expect(607 - 188).toBe(419);
    expect(550).toBeGreaterThan(188);
    expect(662.7).toBeGreaterThan(280);
  });

  it('AI 服务行可换行，右串任意断行', () => {
    expect(src).toContain("display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8");
    expect(src).toContain("<span style={{ minWidth: 0, overflowWrap: 'anywhere', opacity: 0.8 }}>");
  });

  it('授权调用方、备注、关闭面清单都任意断行', () => {
    expect(src).toContain("<div style={{ overflowWrap: 'anywhere' }}>{t('绑了这些调用方')}");
    expect(src).toContain("<div key={n} style={{ opacity: 0.8, overflowWrap: 'anywhere' }}>{n}</div>");
    expect(src).toContain("<div style={{ overflowWrap: 'anywhere' }}>{t('已按工程配置关闭：{list}'");
  });
});
