/**
 * R500 闸（wb34§4「重试参数与注释不符且成功后不复位」）：R473 的退避注释说
 * 「3s 起、逐次 ×2、帽 10s；成功即清」——旧形两处对不上：
 *  ① `retryDelay` 在**首用之前**就翻倍（失败臂先 `min(retryDelay*2, cap)` 再排枪）⇒ 首跑 6s；
 *  ② 成功只停计时器不复位起档 ⇒ 退到过帽后，往后的失败序列永远 10s 起跳。
 * 修法＝先按当前档排枪、再升档（纯算子 nextRetryDelayMs）；成功即复位起档。
 * 桥 mock（⛔ 让 tauri/desktop 进射程——bottomPanelProblems.test.ts 同款）。
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/lib/host/desktop', () => ({
  bridgeStatus: vi.fn(() => Promise.resolve({})),
}));

import { nextRetryDelayMs, RETRY_DELAY_BASE_MS, RETRY_DELAY_CAP_MS } from '../../src/lib/host/statusDock';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R500：statusDock 重试退避与注释对齐（先排枪再升档；成功复位起档）', () => {
  it('① 纯算子：3s 起、×2、帽 10s——6000→10000→10000（帽住不再涨）', () => {
    expect(RETRY_DELAY_BASE_MS).toBe(3000);
    expect(RETRY_DELAY_CAP_MS).toBe(10000);
    expect(nextRetryDelayMs(3000)).toBe(6000);
    expect(nextRetryDelayMs(6000)).toBe(10000);
    expect(nextRetryDelayMs(10000)).toBe(10000);
  });
  it('② 失败臂顺序：先按当前档排枪、再升档（旧形先翻倍＝首跑 6s，与「3s 起」对不上）', () => {
    expect(src, '排枪在先').toMatch(/\}, retryDelay\);\s*\r?\n\s*retryDelay = nextRetryDelayMs\(retryDelay\);/);
    expect(src.includes('retryDelay = Math.min(retryDelay * 2'), '旧形「先翻倍」回潮').toBe(false);
  });
  it('③ 成功臂复位：retryDelay 回起档（到过帽后不永远 10s 起跳）', () => {
    expect(src, '成功即复位').toContain('retryDelay = RETRY_DELAY_BASE_MS;');
  });
});
