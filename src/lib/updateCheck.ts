// 应用内检查更新（桌面壳消费半颗）：纯函数正本在 shared/updateLines.ts（两壳共享一颗主人）。
// R665 改道定罪：旧形吃 `releases/latest`——该端点返回「最近一次发布」而非「本线（v*）最新」，
// ext-v 线一发版，桌面臂就拿扩展 tag 报「prerelease tag」＝通道自噎；且 newer 的下载页兜底也指错。
// 现形：列表 API ＋ pickLineRelease('desktop')，newer.url＝该 release 的页面（html_url 优先）。
import { RELEASES_LIST_URL, compareSemver, pickLineRelease, type ReleaseLine } from '../../shared/updateLines';

export { REPO, RELEASES_LATEST_URL, RELEASES_LIST_URL, compareSemver, parseTag, pickLineRelease, stripLine } from '../../shared/updateLines';
export type { ReleaseLine } from '../../shared/updateLines';

export type UpdateCheck =
  | { state: 'newer'; latest: string; url: string }
  | { state: 'latest'; latest: string }
  | { state: 'error'; why: string };

/** 现值 ⇔ 本线最新正式 release 对账。fetchImpl 可注入（测试腿⛔ 真联网）。 */
export async function checkForUpdates(
  current: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  line: ReleaseLine = 'desktop',
): Promise<UpdateCheck> {
  let resp: Response;
  try {
    resp = await fetchImpl(RELEASES_LIST_URL, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'verilog-visualizer' },
    });
  } catch {
    return { state: 'error', why: 'unreachable' };
  }
  if (!resp.ok) return { state: 'error', why: `http ${resp.status}` };
  let body: unknown;
  try {
    body = await resp.json();
  } catch {
    return { state: 'error', why: 'bad json' };
  }
  const best = pickLineRelease(body, line);
  if (!best) return { state: 'error', why: 'no stable release on line' };
  return compareSemver(best.version, current) > 0
    ? { state: 'newer', latest: best.tag, url: best.url }
    : { state: 'latest', latest: best.tag };
}
