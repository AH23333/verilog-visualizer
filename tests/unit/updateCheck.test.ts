import { describe, expect, it } from 'vitest';
import { RELEASES_LIST_URL, RELEASES_MANIFEST_URL, checkForUpdates, compareSemver, parseTag, pickLineRelease } from '../../src/lib/updateCheck';
import { checkExtensionUpdate } from '../../extension/src/updateCheckExt';

/** 假通道回包（⛔ 真联网——测试腿吃注入 fetch）。 */
const fakeResp = (init: { ok: boolean; status?: number; json?: unknown; throwJson?: boolean }) =>
  ({
    ok: init.ok,
    status: init.status ?? (init.ok ? 200 : 500),
    json: async () => {
      if (init.throwJson) throw new Error('bad body');
      return init.json;
    },
  }) as unknown as Response;

const fetchWith = (r: Response | (() => never)) =>
  (async () => {
    if (typeof r === 'function') (r as () => never)();
    return r;
  }) as unknown as typeof fetch;

describe('updateCheck：版本对账纯函数面', () => {
  it('parseTag：前导 v 容忍；-pre 后缀与垃圾读不懂＝null（⛔ 当新料推给用户）', () => {
    expect(parseTag('v0.2.0')).toEqual([0, 2, 0]);
    expect(parseTag(' 1.20.3 ')).toEqual([1, 20, 3]);
    expect(parseTag('0.3.0-rc.1')).toBeNull();
    expect(parseTag('release-7')).toBeNull();
    expect(parseTag('')).toBeNull();
  });

  it('compareSemver：逐段数字比；相等/读不懂＝0（读不懂当持平⛔ 瞎跳有新版）', () => {
    expect(compareSemver('0.2.0', '0.3.0')).toBe(-1);
    expect(compareSemver('1.0.0', '0.99.99')).toBe(1);
    expect(compareSemver('0.2.0', 'v0.2.0')).toBe(0);
    expect(compareSemver('0.2.0', 'garbage')).toBe(0);
    expect(compareSemver('junk', 'junk')).toBe(0);
  });

  it('pickLineRelease：双线混排各挑各的（ext 新料⛔ 串桌面的账，桌面 0.2.0 不当扩展的新版）', () => {
    const items = [
      { tag_name: 'ext-v0.0.3', prerelease: false, draft: false },
      { tag_name: 'v0.2.0', prerelease: false, draft: false },
      { tag_name: 'v0.1.0', prerelease: false, draft: false },
    ];
    const desk = pickLineRelease(items, 'desktop');
    expect(desk?.version).toBe('0.2.0');
    expect(desk?.url).toContain('/releases/tag/v0.2.0');
    const ext = pickLineRelease(items, 'extension');
    expect(ext?.version).toBe('0.0.3');
  });

  it('pickLineRelease：draft/prerelease/垃圾版号/别线全跳；空册＝null（⛔ 拿别线冒充）', () => {
    expect(pickLineRelease([{ tag_name: 'v0.9.9', draft: true }, { tag_name: 'v1.0.0', prerelease: true }], 'desktop')).toBeNull();
    expect(pickLineRelease([{ tag_name: 'ext-v0.0.3' }], 'desktop')).toBeNull();
    expect(pickLineRelease([{ tag_name: 'v0.3.0-rc.1' }, { tag_name: 'changelog' }], 'desktop')).toBeNull();
    expect(pickLineRelease('not-an-array', 'desktop')).toBeNull();
    expect(pickLineRelease([], 'extension')).toBeNull();
  });

  it('通道有新料＝newer＋该 release 页 URL（tag 带 v 前缀也认）', async () => {
    const res = await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: [{ tag_name: 'v1.0.0' }] })));
    expect(res).toEqual({ state: 'newer', latest: 'v1.0.0', url: `https://github.com/AH23333/verilog-visualizer/releases/tag/v1.0.0` });
  });

  it('持平与落后都报 latest（远端旧于本机＝不是新料）', async () => {
    expect((await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: [{ tag_name: 'v0.2.0' }] })))).state).toBe('latest');
    expect((await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: [{ tag_name: 'v0.1.0' }] })))).state).toBe('latest');
  });

  it('R665 定罪回归：ext 线发得再新，桌面臂也不噎（旧形吃 releases/latest＝拿 ext tag 报 prerelease）', async () => {
    const res = await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: [{ tag_name: 'ext-v9.9.9' }, { tag_name: 'v0.2.0' }] })));
    expect(res).toEqual({ state: 'latest', latest: 'v0.2.0' });
  });

  it('离线/非 200/坏 json/本线无正式档各走 error 臂——没接通⛔ 报成已是最新', async () => {
    expect(await checkForUpdates('0.2.0', fetchWith(() => { throw new Error('net down'); })))
      .toEqual({ state: 'error', why: 'manifest unreachable; api unreachable' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: false, status: 403 }))))
      .toEqual({ state: 'error', why: 'manifest http 403; api http 403' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, throwJson: true }))))
      .toEqual({ state: 'error', why: 'manifest bad json; api bad json' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: [] }))))
      .toEqual({ state: 'error', why: 'no stable release on line' });
  });

  it('GitHub API 403 时静态版本册仍能判新料（本次故障的回归钉）', async () => {
    const seen: string[] = [];
    const fetchByUrl = (async (url: string) => {
      seen.push(String(url));
      return String(url).includes('releases.json')
        ? fakeResp({ ok: true, json: [{ tag_name: 'v0.2.1' }] })
        : fakeResp({ ok: false, status: 403 });
    }) as unknown as typeof fetch;
    const res = await checkForUpdates('0.2.0', fetchByUrl);
    expect(res).toEqual({ state: 'newer', latest: 'v0.2.1', url: 'https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.1' });
    expect(seen.some((u) => u === RELEASES_MANIFEST_URL)).toBe(true);
    expect(seen.some((u) => u === RELEASES_LIST_URL)).toBe(true);
  });

  it('静态册旧了、API 有更高版本时取更高者（双通道不是谁先谁赢）', async () => {
    const fetchByUrl = (async (url: string) => String(url).includes('releases.json')
      ? fakeResp({ ok: true, json: [{ tag_name: 'v0.2.0' }] })
      : fakeResp({ ok: true, json: [{ tag_name: 'v0.3.0' }] })) as unknown as typeof fetch;
    const res = await checkForUpdates('0.2.0', fetchByUrl);
    expect(res).toEqual({ state: 'newer', latest: 'v0.3.0', url: 'https://github.com/AH23333/verilog-visualizer/releases/tag/v0.3.0' });
  });

  it('双通道 URL 在账（静态版本册 + API 兜底）', () => {
    expect(RELEASES_MANIFEST_URL).toContain('/verilog-visualizer/releases.json');
    expect(RELEASES_LIST_URL).toContain('/releases?');
  });
});

describe('updateCheckExt：扩展线宿主纯臂（R665）', () => {
  it('ext-v 线新料：挑本线最新正式档（桌面 v9.9.9 再新也不串扩展的账）', async () => {
    const res = await checkExtensionUpdate('0.0.2', async () => ({
      ok: true, status: 200,
      json: async () => [{ tag_name: 'ext-v0.0.3' }, { tag_name: 'v9.9.9' }, { tag_name: 'ext-v0.0.2' }],
    }));
    expect(res).toEqual({ state: 'newer', version: '0.0.3', url: 'https://github.com/AH23333/verilog-visualizer/releases/tag/ext-v0.0.3' });
  });

  it('持平＝latest；落后＝latest（远端旧于本机不是新料）', async () => {
    const r1 = await checkExtensionUpdate('0.0.3', async () => ({ ok: true, status: 200, json: async () => [{ tag_name: 'ext-v0.0.3' }, { tag_name: 'v1.0.0' }] }));
    expect(r1.state).toBe('latest');
    const r2 = await checkExtensionUpdate('9.9.9', async () => ({ ok: true, status: 200, json: async () => [{ tag_name: 'ext-v0.0.3' }] }));
    expect(r2.state).toBe('latest');
  });

  it('非 200/整颗抛/本线无正式档＝error 三臂（没接通⛔ 报成已是最新）', async () => {
    const a = await checkExtensionUpdate('0.0.3', async () => ({ ok: false, status: 403, json: async () => [] }));
    expect(a.state === 'error' && a.why).toBe('http 403');
    const b = await checkExtensionUpdate('0.0.3', async () => { throw new Error('net'); });
    expect(b.state === 'error' && b.why).toBe('unreachable');
    const c = await checkExtensionUpdate('0.0.3', async () => ({ ok: true, status: 200, json: async () => [{ tag_name: 'v0.2.0' }] }));
    expect(c.state === 'error' && c.why).toBe('no stable release on line');
  });
});
