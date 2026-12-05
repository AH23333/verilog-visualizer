/** R940：280 档状态栏把英文角标压进省略号，且全句没有悬停/可访问名——窄档只剩「Desktop · AI backend…」。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const bridgeStatus = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/host/desktop', () => ({ bridgeStatus }));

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
  bridgeStatus.mockReset();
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

describe('R940：运行环境角标窄档全名', () => {
  it('① 文本、title、aria-label 三处同句——截断时有悬停全名，读屏也听得到完整状态', async () => {
    bridgeStatus.mockResolvedValue({ shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0 });
    const dock = await import('../../src/lib/host/statusDock');
    dock.installStatusDock();
    await vi.waitFor(() => expect(statusElement.dataset.vvStatus).toBe('ok'));
    const text = statusElement.textContent;
    expect(text).toContain('桌面版');
    expect(statusElement.attrs.get('title')).toBe(text);
    expect(statusElement.attrs.get('aria-label')).toBe(text);
  });

  it('② 源码里 title 与 aria-label 都由 paint 的同一颗 text 写入（⛔ 一处全句一处泛名）', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain("host.setAttribute('title', text)");
    expect(src).toContain("host.setAttribute('aria-label', text)");
  });
});
