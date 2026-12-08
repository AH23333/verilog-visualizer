// R665：两壳共享的版本线对账纯函数（一仓两发布线：桌面 `v*` ／ 扩展 `ext-v*`）。
// 唯一主人的理由：R664 只建了桌面半颗，通道吃 `releases/latest`——那个端点返回「最近一次
// 发布」而非「本线最新」＝两线并存后必错账（ext 发版当天，桌面检查更新就会拿 ext tag 噎死，
// 且「帮助 ▸ 检查更新」在扩展 webview 里报的是桌面版本＝语义分家）。两壳 import 本档＝一颗主人。
// 纪律同 R664：版本号唯一主人＝各自 package.json（调用方现读传入，本模块⛔ 手抄）。
export const REPO = 'AH23333/verilog-visualizer';
/** 人去的页面（重定向到最新 release——两线混排，只作兜底不当判据）。 */
export const RELEASES_LATEST_URL = `https://github.com/${REPO}/releases/latest`;
/** 机器读的静态版本册（GitHub Pages，CORS 开；无 API 限流，检查更新首选）。 */
export const RELEASES_MANIFEST_URL = `https://ah23333.github.io/verilog-visualizer/releases.json`;
/** GitHub API 列表（未登录限流 60 次/时；只作静态册读不到时的兜底）。 */
export const RELEASES_LIST_URL = `https://api.github.com/repos/${REPO}/releases?per_page=30`;

export type ReleaseLine = 'desktop' | 'extension';
const LINE_PREFIX: Record<ReleaseLine, string> = { desktop: 'v', extension: 'ext-v' };

/** 纯 tag → 版本串：剥本线前缀（'v0.2.0'/'ext-v0.0.3' → '0.2.0'/'0.0.3'）；非本线＝null。 */
export function stripLine(raw: string, line: ReleaseLine): string | null {
  const s = String(raw ?? '').trim();
  const prefix = line === 'extension' ? LINE_PREFIX.extension : LINE_PREFIX.desktop;
  if (!s.startsWith(prefix) || s.length <= prefix.length) return null;
  return s.slice(prefix.length);
}

/** '0.2.0'（或带前导 v）→ [major, minor, patch]；-pre 后缀＝非正式档（判 null⛔ 当新料推给用户）。 */
export function parseTag(raw: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(raw ?? '').trim());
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

/** 从 `GET /repos/{repo}/releases` 的返回里挑指定线的最新正式 release。
 *  非列表/draft/prerelease/别线 tag/垃圾版号全跳过；本线无正式档＝null（⛔ 拿别线冒充新料）。 */
export function pickLineRelease(items: unknown, line: ReleaseLine): { tag: string; version: string; url: string } | null {
  if (!Array.isArray(items)) return null;
  let best: { tag: string; version: string; url: string } | null = null;
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const o = it as { tag_name?: unknown; prerelease?: unknown; draft?: unknown; html_url?: unknown };
    if (o.prerelease === true || o.draft === true) continue;
    const tag = typeof o.tag_name === 'string' ? o.tag_name.trim() : '';
    const version = stripLine(tag, line);
    if (version === null || !parseTag(version)) continue;
    const url = typeof o.html_url === 'string' && o.html_url
      ? o.html_url
      : `${RELEASES_LATEST_URL.replace('/latest', '')}/tag/${encodeURIComponent(tag)}`;
    if (!best || compareSemver(version, best.version) > 0) best = { tag, version, url };
  }
  return best;
}
