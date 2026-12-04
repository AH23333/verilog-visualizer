import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  showNotice, holdNotice, releaseNotice, getActiveNotices, clearAllNotices,
} from '../../src/app/noticeService';

beforeEach(() => { vi.useFakeTimers(); clearAllNotices(); });
afterEach(() => { clearAllNotices(); vi.useRealTimers(); });

describe('R667tk：提示自动退的悬停/焦点暂停', () => {
  it('hold 停表：超原时长仍在；release 从剩余续跑（不重给满一轮）', () => {
    const h = showNotice('长句', { timeoutMs: 100 });
    vi.advanceTimersByTime(40);
    holdNotice(h.id);
    vi.advanceTimersByTime(500);
    expect(getActiveNotices()).toHaveLength(1);

    releaseNotice(h.id);
    vi.advanceTimersByTime(59);
    expect(getActiveNotices()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(getActiveNotices()).toHaveLength(0);
  });

  it('sticky 提示 hold/release 都不改驻留（本来就无计时）', () => {
    const h = showNotice('常驻', { sticky: true });
    holdNotice(h.id);
    releaseNotice(h.id);
    vi.advanceTimersByTime(60_000);
    expect(getActiveNotices()).toHaveLength(1);
  });

  it('剩余归零后 release 立即退场（⛔ 补一轮满时长）', () => {
    const h = showNotice('到点', { timeoutMs: 100 });
    vi.advanceTimersByTime(100);
    holdNotice(h.id);   // 定时器已先触发＝hold no-op
    releaseNotice(h.id);
    expect(getActiveNotices()).toHaveLength(0);
  });
});
