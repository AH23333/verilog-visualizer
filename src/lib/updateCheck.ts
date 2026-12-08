// 应用内检查更新（桌面壳消费半颗）：纯函数正本在 shared/updateLines.ts（两壳共享一颗主人）。
// R665 改道定罪：旧形吃 `releases/latest`——该端点返回「最近一次发布」而非「本线（v*）最新」，
// ext-v 线一发版，桌面臂就拿扩展 tag 报「prerelease tag」＝通道自噎；且 newer 的下载页兜底也指错。
// 现形：静态版本册（GitHub Pages，无 API 限流）＋ Releases 列表 API 双读，按线过滤后取更高者；
// API 未登录 60 次/时，403 时静态册仍能把版本对账跑完。
import { RELEASES_MANIFEST_URL, RELEASES_LIST_URL, compareSemver, pickLineRelease, type ReleaseLine } from '../../shared/updateLines';

export { REPO, RELEASES_LATEST_URL, RELEASES_MANIFEST_URL, RELEASES_LIST_URL, compareSemver, parseTag, pickLineRelease, stripLine } from '../../shared/updateLines';
export type { ReleaseLine } from '../../shared/updateLines';

export type UpdateCheck =
  | { state: 'newer'; latest: string; url: string }
  | { state: 'latest'; latest: string }
  | { state: 'error'; why: string };

type Release = { tag: string; version: string; url: string };
type ListRead = { items?: unknown; why: string };

const REQUEST_TIMEOUT_MS = 4000;

/** 单通道读列表：网络错/非 200/坏 JSON 都收成一句 why，绝不把失败读成“空列表＝已最新”。 */
async function readReleaseList(url: string, fetchImpl: typeof fetch): Promise<ListRead> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetchImpl(url, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'verilog-visualizer' },
      signal: ctrl.signal,
      cache: 'no-store',
    } as RequestInit);
    if (!resp.ok) return { why: `http ${resp.status}` };
    try {
      return { items: await resp.json(), why: '' };
    } catch {
      return { why: 'bad json' };
    }
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String((e as { name?: unknown }).name) : '';
    return { why: name === 'AbortError' ? 'timeout' : 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

/** 现值 ⇔ 本线最新正式 release 对账。fetchImpl 可注入（测试腿⛔ 真联网）。
 *  静态册和 API 并行读：任一通道给出本线正式档即可判；两边都有则取版本更高者。 */
export async function checkForUpdates(
  current: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  line: ReleaseLine = 'desktop',
): Promise<UpdateCheck> {
  const [manifest, api] = await Promise.all([
    readReleaseList(RELEASES_MANIFEST_URL, fetchImpl),
    readReleaseList(RELEASES_LIST_URL, fetchImpl),
  ]);
  const best = [manifest.items, api.items]
    .map((items) => pickLineRelease(items, line))
    .filter((item): item is Release => item !== null)
    .reduce<Release | null>((acc, item) => (!acc || compareSemver(item.version, acc.version) > 0 ? item : acc), null);
  if (!best) {
    const why = [manifest.why && `manifest ${manifest.why}`, api.why && `api ${api.why}`]
      .filter(Boolean)
      .join('; ') || 'no stable release on line';
    return { state: 'error', why };
  }
  return compareSemver(best.version, current) > 0
    ? { state: 'newer', latest: best.tag, url: best.url }
    : { state: 'latest', latest: best.tag };
}
