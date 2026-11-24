/**
 * R500 闸（wb34§4「重试参数与注释不符且成功后不复位」）：R473 的退避注释说
 * 「3s 起、逐次 ×2、帽 10s；成功即清」——旧形两处对不上：
 *  ① `retryDelay` 在**首用之前**就翻倍（失败臂先 `min(retryDelay*2, cap)` 再排枪）⇒ 首跑 6s；
 *  ② 成功只停计时器不复位起档 ⇒ 退到过帽后，往后的失败序列永远 10s 起跳。
 * 修法＝先按当前档排枪、再升档（纯算子 nextRetryDelayMs）；成功即复位起档。
 * 桥 mock（⛔ 让 tauri/desktop 进射程——bottomPanelProblems.test.ts 同款）。
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

const bridgeStatus = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/host/desktop', () => ({ bridgeStatus }));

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

class FakeStatusElement {
  textContent = '';
  dataset: Record<string, string> = {};
  style = { cssText: '', position: '' };
  parentElement: FakeStatusElement | null = null;
  private attributes = new Map<string, string>();

  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  appendChild(child: FakeStatusElement): FakeStatusElement {
    child.parentElement = this;
    return child;
  }
}

let statusElement: FakeStatusElement;
let body: FakeStatusElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  bridgeStatus.mockReset();
  statusElement = new FakeStatusElement();
  body = new FakeStatusElement();
  body.dataset.ideShell = '0';
  vi.stubGlobal('document', {
    body,
    createElement: () => statusElement,
    querySelector: () => null,
    addEventListener: vi.fn(),
  });
  vi.stubGlobal('window', { addEventListener: vi.fn() });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function bootStatusDock(): Promise<void> {
  const dock = await import('../../src/lib/host/statusDock');
  dock.installStatusDock();
  await vi.advanceTimersByTimeAsync(0);
}

describe('statusDock 启动首读宽限', () => {
  it('① 首读失败保持识别中，3s 后重试成功立即恢复', async () => {
    bridgeStatus
      .mockRejectedValueOnce(new Error('bridge not ready'))
      .mockResolvedValueOnce({ shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0 });

    await bootStatusDock();

    expect(statusElement.textContent).toBe('正在识别运行环境…');
    expect(statusElement.dataset.vvStatus).toBe('waiting');
    expect(bridgeStatus).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3000);

    expect(bridgeStatus).toHaveBeenCalledTimes(2);
    expect(statusElement.textContent).toContain('桌面版');
    expect(statusElement.dataset.vvStatus).toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('② 连续第二次失败才显示读取失败', async () => {
    bridgeStatus.mockRejectedValue(new Error('bridge unavailable'));

    await bootStatusDock();
    await vi.advanceTimersByTimeAsync(3000);

    expect(bridgeStatus).toHaveBeenCalledTimes(2);
    expect(statusElement.textContent).toBe('状态读不出（读取失败）');
    expect(statusElement.dataset.vvStatus).toBe('fail');
  });

  it('③ 故障后的下一次成功清除失败态并停掉退避重试', async () => {
    bridgeStatus
      .mockRejectedValueOnce(new Error('bridge not ready'))
      .mockRejectedValueOnce(new Error('bridge unavailable'))
      .mockResolvedValueOnce({ shell: 'desktop', gatesPresent: true, bridgeListening: true, pendingApprovals: 0 });

    await bootStatusDock();
    await vi.advanceTimersByTimeAsync(3000);
    expect(statusElement.dataset.vvStatus).toBe('fail');

    await vi.advanceTimersByTimeAsync(6000);

    expect(statusElement.textContent).toContain('AI 桥接就绪');
    expect(statusElement.dataset.vvStatus).toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
  });
});
