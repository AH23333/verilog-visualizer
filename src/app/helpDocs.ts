/**
 * 帮助菜单的内置文档：正文随前端包一起编译（Vite `?raw`），与当前打开的工程目录无关。
 * ⛔ 不要再把这些文档当成工程根下的 `README.md` / `docs/…` 去读盘——空工程里没有它们。
 */
import userGuideRaw from '../../docs/USER_GUIDE.md?raw';
import readmeRaw from '../../README.md?raw';

export type HelpDocId = 'getting-started' | 'readme';

export interface HelpDoc {
  /** tab 标题（i18n 键；README 本身不翻）。 */
  title: string;
  /** 文档在仓库里的来源，仅用于展示；不参与任何读盘/写盘。 */
  source: string;
  body: string;
}

export const HELP_DOCS: Record<HelpDocId, HelpDoc> = {
  'getting-started': { title: '使用指南', source: 'docs/USER_GUIDE.md', body: userGuideRaw },
  readme: { title: 'README', source: 'README.md', body: readmeRaw },
};

/** dockview 的参数是持久化回放的 unknown——只认 readme，其余（含旧布局/坏值）一律回落使用指南。 */
export function helpDocOf(value: unknown): HelpDoc {
  return value === 'readme' ? HELP_DOCS.readme : HELP_DOCS['getting-started'];
}

/** 内嵌档里的相对链接在应用里没有工程根可解——改指 GitHub 上的同仓文件；图片（README 徽章/图标）
 *  离线时只会碎图，直接摘掉，正文照读。 */
export function tidyHelpHtml(html: string): string {
  return html
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<p[^>]*>\s*<\/p>/gi, '')
    .replace(/href="\.\/([^"]+)"/g, (_m, rel: string) => `href="https://github.com/AH23333/verilog-visualizer/blob/agent/${rel}"`);
}

/** marked 不带 GitHub 风格的标题 id；USER_GUIDE 的目录是 `#中文--english` 形——
 *  给 h1–h6 补同款 slug，目录才点得动。 */
export function addHeadingIds(html: string): string {
  return html.replace(/<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>/g, (_m, level: string, attrs: string, inner: string) => {
    if (/\bid=/.test(attrs)) return `<h${level}${attrs}>${inner}</h${level}>`;
    return `<h${level}${attrs} id="${headingSlug(inner)}">${inner}</h${level}>`;
  });
}

function headingSlug(inner: string): string {
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
  const text = inner
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_m, e: string) => entities[e] ?? '');
  // GitHub slugger：逐空格换 '-'（⛔ 合并连续空格——` / ` 要落成 '--'）。
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
}
