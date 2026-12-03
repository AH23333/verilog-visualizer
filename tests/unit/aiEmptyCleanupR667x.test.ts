import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * R667x（c46）：AI 面板空态去重。
 * 抬头已有「AI 助手」，输入框已有「问点什么，或让它改代码…」；
 * 空态中心再念一遍两句话＝同一屏三处/两处重复。空态只留 sparkle。
 */
describe('R667x AI 面板空态去重', () => {
  const panel = stripComments(read('src/app/AIPanel.tsx'));
  const start = panel.indexOf('data-workbench-ai-empty');
  const empty = panel.slice(start, panel.indexOf('</ThreadPrimitive.Empty>', start));

  it('空态不再重复面板头标题与输入占位句', () => {
    expect(empty).not.toContain("t('AI 助手')");
    expect(empty).not.toContain("t('问点什么，或让它改代码…')");
  });

  it('抬头与输入占位仍各留一份', () => {
    expect(panel).toContain("data-workbench-ai-header-title=\"\"");
    expect(panel).toContain("t('AI 助手')");
    expect(panel).toContain("placeholder={noHost ? t(");
    expect(panel).toContain("t('问点什么，或让它改代码…')");
  });
});
