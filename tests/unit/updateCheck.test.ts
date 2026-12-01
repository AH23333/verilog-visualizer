import { describe, expect, it } from 'vitest';
import { RELEASES_LATEST_URL, checkForUpdates, compareSemver, parseTag } from '../../src/lib/updateCheck';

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

  it('通道有新料＝newer＋下载页 URL（tag 带 v 前缀也认）', async () => {
    const res = await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: { tag_name: 'v1.0.0' } })));
    expect(res).toEqual({ state: 'newer', latest: 'v1.0.0', url: RELEASES_LATEST_URL });
  });

  it('持平与落后都报 latest（远端旧于本机＝不是新料）', async () => {
    expect((await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: { tag_name: '0.2.0' } })))).state).toBe('latest');
    expect((await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: { tag_name: '0.1.0' } })))).state).toBe('latest');
  });

  it('离线/非 200/坏 json/缺 tag/预发布档各走 error 臂——没接通⛔ 报成已是最新', async () => {
    expect(await checkForUpdates('0.2.0', fetchWith(() => { throw new Error('net down'); }))).toEqual({ state: 'error', why: 'unreachable' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: false, status: 403 })))).toEqual({ state: 'error', why: 'http 403' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, throwJson: true })))).toEqual({ state: 'error', why: 'bad json' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: { name: 'oops' } })))).toEqual({ state: 'error', why: 'no tag' });
    expect(await checkForUpdates('0.2.0', fetchWith(fakeResp({ ok: true, json: { tag_name: 'v0.3.0-rc.1' } })))).toEqual({ state: 'error', why: 'prerelease tag' });
  });
});
