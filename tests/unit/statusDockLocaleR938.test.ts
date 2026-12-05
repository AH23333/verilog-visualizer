/**
 * R938：英文界面状态栏还露中文——工程目录前缀缺译，运行环境角标更是整颗停在中文。
 * 角标是纯 DOM，不在 React 树里：`setLocale` 广播没人接，换档后它不会自己翻面。
 * 本闸钉：① 前缀词条在英文表；② 角标订阅置档广播，拿最后一次读数按新语言重画，
 * 且换档不重新读 status（§9.5 每次读都进账）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const h = vi.hoisted(() => ({
  locale: 'zh-CN' as 'zh-CN' | 'en',
  subs: new Set<(l: string) => void>(),
  bridgeStatus: vi.fn(),
}));

vi.mock('../../src/i18n', () => ({
  t: (msg: string): string => {
    if (h.locale !== 'en') return msg;
    const en: Record<string, string> = {
      '正在识别运行环境…': 'Detecting the runtime environment…',
      '运行环境状态': 'Runtime status',
      '桌面版': 'Desktop',
      'AI 后台待命': 'AI backend idle',
      '状态读不出（读取失败）': 'Status unavailable (read failed)',
    };
    return en[msg] ?? msg;
  },
  subscribeLocale: (cb: (l: string) => void): (() => void) => {
    h.subs.add(cb);
    return () => { h.subs.delete(cb); };
  },
}));
vi.mock('../../src/lib/host/desktop', () => ({ bridgeStatus: h.bridgeStatus }));

class FakeStatusElement {
  textContent = '';
  dataset: Record<string, string> = {};
  style = { cssText: '', position: '' };
  parentElement: FakeStatusElement | null = null;
  attrs = new Map<string, string>();
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  appendChild(child: FakeStatusElement): FakeStatusElement { child.parentElement = this; return child; }
}

let statusElement: FakeStatusElement;

beforeEach(() => {
  vi.resetModules();
  h.locale = 'zh-CN';
  h.subs.clear();
  h.bridgeStatus.mockReset();
  statusElement = new FakeStatusElement();
  const body = new FakeStatusElement();
  body.dataset.ideShell = '0';
  vi.stubGlobal('document', {
    body,
    createElement: () => statusElement,
    querySelector: () => null,
    addEventListener: vi.fn(),
  });
  vi.stubGlobal('window', { addEventListener: vi.fn() });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('R938：英文界面状态栏两处中文', () => {
  it('① 工程目录前缀在英文表里', () => {
    const en = readFileSync(join(__dirname, '..', '..', 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'工程目录：': 'Project folder: '");
  });

  it('② 角标换档后按旧读数翻面，且不重读 status', async () => {
    h.bridgeStatus.mockResolvedValue({ shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0 });
    const dock = await import('../../src/lib/host/statusDock');
    dock.installStatusDock();
    await vi.waitFor(() => expect(statusElement.dataset.vvStatus).toBe('ok'));
    expect(statusElement.textContent).toBe('桌面版 · AI 后台待命');
    expect(statusElement.attrs.get('aria-label')).toBe('桌面版 · AI 后台待命');
    expect(statusElement.attrs.get('title')).toBe('桌面版 · AI 后台待命');

    h.locale = 'en';
    for (const cb of h.subs) cb('en');

    expect(statusElement.textContent).toBe('Desktop · AI backend idle');
    expect(statusElement.attrs.get('aria-label')).toBe('Desktop · AI backend idle');
    expect(statusElement.attrs.get('title')).toBe('Desktop · AI backend idle');
    expect(h.bridgeStatus).toHaveBeenCalledTimes(1);
  });
});
