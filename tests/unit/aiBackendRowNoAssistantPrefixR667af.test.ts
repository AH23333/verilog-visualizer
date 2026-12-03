import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667af（c54）：AI 面板状态行不再重复「助手」。
 * 抬头已经是「AI 助手」，下面状态行再写「助手 · opencode（Agent 主运行时）」，
 * 同一身份念两遍；状态行只留真后端名（speaker）。
 */
describe('R667af AI 状态行去助手前缀', () => {
  const panel = read('src/app/AIPanel.tsx');

  it('状态行只保留 speaker', () => {
    expect(panel).not.toContain("{t('助手')} · {speaker}");
    expect(panel).toContain('<>{speaker}</>');
  });
});
