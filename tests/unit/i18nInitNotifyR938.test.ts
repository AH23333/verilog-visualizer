/** R938：`initLocale()` 装载期定档也要广播——否则先于 React 挂载的纯 DOM 消费者永远停在定档前的语言。 */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('R938：装载期定档广播', () => {
  it('initLocale 读 meta 后通知订阅者，纯 DOM 消费者能按新语言重画', async () => {
    vi.stubGlobal('document', {
      querySelector: (sel: string) => sel.includes('vv-locale') ? { getAttribute: () => 'en' } : null,
      documentElement: { setAttribute: vi.fn() },
    });
    const i18n = await import('../../src/i18n');
    const seen: string[] = [];
    i18n.subscribeLocale((l) => seen.push(l));
    expect(i18n.initLocale()).toBe('en');
    expect(seen).toEqual(['en']);
    expect(i18n.getLocale()).toBe('en');
  });
});
