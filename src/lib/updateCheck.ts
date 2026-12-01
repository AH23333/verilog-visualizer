// 应用内检查更新（纯函数面）：GitHub Releases 通道版本对账。
// 纪律：版本号唯一主人＝根 package.json（versionSync 尺同源，本模块⛔ 手抄）；
// 失败与「已是最新」分两臂说（网络没通⛔ 报成没新版）；预发布档 tag（-rc/-beta）不当新料。
export const REPO = 'AH23333/verilog-visualizer';
/** 人去的下载页（重定向到最新正式 release）。 */
export const RELEASES_LATEST_URL = `https://github.com/${REPO}/releases/latest`;
/** 机器读的账：GitHub Releases API（未登录限流 60 次/时·手动点检档够用）。 */
export const RELEASES_API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

export type UpdateCheck =
  | { state: 'newer'; latest: string; url: string }
  | { state: 'latest'; latest: string }
  | { state: 'error'; why: string };

/** tag → [major, minor, patch]；前导 v 容忍，-pre 后缀＝非正式档（判 null⛔ 当新料推给用户）。 */
export function parseTag(raw: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(raw.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** a<b＝-1；a>b＝1；相等或任一边读不懂＝0（读不懂当持平⛔ 瞎跳「有新版」）。 */
export function compareSemver(a: string, b: string): number {
  const pa = parseTag(a), pb = parseTag(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/** 现值 ⇔ 通道最新 release 对账。fetchImpl 可注入（测试腿⛔ 真联网）。 */
export async function checkForUpdates(
  current: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<UpdateCheck> {
  let resp: Response;
  try {
    resp = await fetchImpl(RELEASES_API_URL, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': REPO },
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
  const tag = body && typeof body === 'object' && 'tag_name' in body ? (body as { tag_name: unknown }).tag_name : '';
  if (typeof tag !== 'string' || !tag) return { state: 'error', why: 'no tag' };
  if (!parseTag(tag)) return { state: 'error', why: 'prerelease tag' };
  return compareSemver(tag, current) > 0
    ? { state: 'newer', latest: tag, url: RELEASES_LATEST_URL }
    : { state: 'latest', latest: tag };
}
