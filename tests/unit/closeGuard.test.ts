// 审查 C2：whenQuickInputIdle 超时兜底（closeGuard.ts）。旧形只等订阅通知——队首永不结算时
// Promise 永挂 ⇒ dialogQueue 卡死 ⇒ 脏格关闭守卫静默全灭。node 环境（quickInput 服务层纯逻辑无 DOM）。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { whenQuickInputIdle } from '../../src/app/closeGuard';
import { showInput, getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';

describe('whenQuickInputIdle（审查 C2：超时兜底）', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('队空＝立即 true（⛔ 空转）', async () => {
    await expect(whenQuickInputIdle()).resolves.toBe(true);
  });

  it('队首结算＝true（订阅通知路径照旧）', async () => {
    void showInput({ prompt: 'x' });
    const p = whenQuickInputIdle();
    finishRequest(getActiveRequest()!, undefined);
    await expect(p).resolves.toBe(true);
  });

  it('队首永不结算＝30s 超时放行为 false（旧形＝永挂）', async () => {
    vi.useFakeTimers();
    void showInput({ prompt: 'stuck' });
    let settled: boolean | 'pending' = 'pending';
    void whenQuickInputIdle().then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled, '没到点不抢跑').toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(settled, '30s 到点要放行（false＝超时）').toBe(false);
    const req = getActiveRequest();   // 清场：结算掉卡着的请求，⛔ 污染别的测试档
    if (req) finishRequest(req, undefined);
  });
});
