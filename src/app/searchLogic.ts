/**
 * 批次 C1：全局搜索视图的纯逻辑（高亮范围钳位／分组行／截断提示——⛔ React/DOM/桥依赖，node 单测直跑）。
 *
 * 为什么单独一颗：这三件事全是「把回包数字变成屏幕像素前的判定」，住在组件里就只能起窗点验；
 * 抽成纯函数后 vitest 直接打（高亮越界钳位是超长行截短后最容易画歪的一刀）。
 *
 * DTO 类型本地重声明＝**结构同形**（TS 按形状相容）：desktop.ts 的 SearchReceipt 可直接喂这里，
 * 宿主形状变了在 SearchView 的调用边界 tsc 当场红——⛔ import desktop 把 rpc/审批浮卡装载
 * 拖进 node 测试环境（那颗文件模块级 installApprovalDock 有副作用）。
 */

/** 一处命中（line/col 1 起、字符列；text 可能被宿主折帽截短）。 */
export interface SearchHitDto { line: number; col: number; len: number; text: string; textTruncated: boolean }
/** 一颗文件的命中组（file＝根相对名，'/' 分隔）。 */
export interface SearchFileDto { file: string; hits: SearchHitDto[] }
/** 搜索回包（与 desktop.ts 的 SearchReceipt 结构同形）。 */
export interface SearchReceiptDto {
  results: SearchFileDto[];
  matchCount: number;
  truncated: boolean;
  truncatedReason: string | null;
  scannedFiles: number;
}

/** 搜索组头的文件短脸（R667az）：`examples/example_counter4 (2).v` 与四份同前缀文件
 *  在 260px 侧栏里都会被截成同一个 `examples/example_counter...`，读者分不出点哪份。
 *  只念基名，完整相对路径留 title/aria。 */
export function searchFileFace(path: string): string {
  const parts = path.split(/[\\/]/).filter((s) => s !== '');
  return parts.length === 0 ? path : parts[parts.length - 1];
}

/** 命中行悬停句（R667ba）：行号已在行首，tooltip 再念一次坐标是浪费；有正文就念正文，
 *  超长被宿主折帽时补 `⋯` 说破。空行才退回坐标。 */
export function searchHitTooltip(hit: SearchHitDto, where: string): string {
  const text = hit.text.trimEnd();
  return text === '' ? where : `${text}${hit.textTruncated ? ' ⋯' : ''}`;
}

/** 高亮段：text 内 0 起的 [start,end)。越界钳进可见文本（宿主折帽后的短行里，命中可能整段或
 *  半段落在可见窗外——⛔ 把 slice 的负数/越界语义当钳位用）。 */
export function clampRange(col: number, len: number, textLen: number): [number, number] {
  const start = Math.max(0, Math.min(col - 1, textLen));
  const end = Math.max(start, Math.min(col - 1 + len, textLen));
  return [start, end];
}

/** 把命中行文本按高亮段切成渲染分段（普通/高亮交替——高亮主人唯一一颗，⛔ 视图里再切一遍）。 */
export function splitHitText(hit: SearchHitDto): Array<{ text: string; mark: boolean }> {
  const [s, e] = clampRange(hit.col, hit.len, hit.text.length);
  const out: Array<{ text: string; mark: boolean }> = [];
  if (s > 0) out.push({ text: hit.text.slice(0, s), mark: false });
  if (e > s) out.push({ text: hit.text.slice(s, e), mark: true });
  if (e < hit.text.length) out.push({ text: hit.text.slice(e), mark: false });
  return out;
}

/** 分组显示行：宿主已按文件分组，这里只补计数（lineCount＝去重行数——同一行多处命中只占一行脸）。
 *  ⛔ 重排序：宿主序（根相对名排序）就是正本，前端再排一次＝两判据。 */
export interface SearchFileRowDto { file: string; hits: SearchHitDto[]; lineCount: number }
export function groupRows(r: SearchReceiptDto): SearchFileRowDto[] {
  return r.results.map((f) => ({ file: f.file, hits: f.hits, lineCount: new Set(f.hits.map((h) => h.line)).size }));
}

/** 截断提示的档位（哪颗帽咬下去）。数据而⛔ 译文——消费端（SearchView）按档喂 t() 字面量，
 *  i18n 完备性闸扫的是 JSX 里那颗 `t('…')`，这里⛔ 造第二套句子主人。 */
export type SearchTruncationKey = 'match' | 'file' | 'scan' | 'bytes';
export function truncationKey(r: SearchReceiptDto): SearchTruncationKey | null {
  if (!r.truncated) return null;
  const k = r.truncatedReason;
  return k === 'match' || k === 'file' || k === 'scan' || k === 'bytes' ? k : null;
}

/* ── B69：替换侧的纯判据（⛔ tsx 里再算一遍）── */

/** include/exclude 输入框原文 → glob 数组（逗号分隔、逐项去空白去空——VS Code 同款分隔面；
 *  ⛔ 这里做合法性判——宿主 arg_globs 逐颗校验〔坏 glob 它拒，UI 把 why 原样上屏〕）。 */
export function parseGlobs(text: string): string[] {
  return text.split(',').map((s) => s.trim()).filter((s) => s !== '');
}

/** 替换预览读数（spots＝宿主全量命中数〔**不止列出 hits**——截断时照实说〕、files、capped）。 */
export interface ReplacePreview { spots: number; files: number; capped: boolean }
export function replacePreviewOf(r: SearchReceiptDto): ReplacePreview {
  return { spots: r.matchCount, files: r.results.length, capped: r.truncated };
}

/** 替换防错位闸：当前输入与开枪快照逐键相等（查询/三开关/include/exclude 任一动了而回包
 *  没换＝预览是旧账，替换禁用〔⛔ 拿旧预览替新查询——父会话「三开关真生效」的背面〕）。 */
export function isReplaceReady(
  current: { query: string; opts: { caseSensitive: boolean; regex: boolean; wholeWord: boolean }; include: string; exclude: string },
  stamp: { query: string; opts: { caseSensitive: boolean; regex: boolean; wholeWord: boolean }; include: string; exclude: string } | null,
): boolean {
  if (stamp === null) return false;
  return stamp.query === current.query
    && stamp.opts.caseSensitive === current.opts.caseSensitive
    && stamp.opts.regex === current.opts.regex
    && stamp.opts.wholeWord === current.opts.wholeWord
    && stamp.include === current.include
    && stamp.exclude === current.exclude;
}
