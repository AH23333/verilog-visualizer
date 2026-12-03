import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667au AI 后端下拉有位标', () => {
  it('下拉前念「后端」，title 说明下一轮生效', () => {
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).toContain("{t('AI 服务')}</span>");
    expect(panel).toContain("t('AI 服务：切换从下一轮生效（正在跑的那轮照旧跑完）。')");
  });
});
