/**
 * UI 拉齐批 B55：输出日志的「文件:行」链接化（VS Code 输出面板同款——编译留档里的
 *  `rtl/uart_tx.v:42[:7]` 段可点，点＝开源码格落行）。
 *
 * 纯逻辑（⛔ React/桥依赖，node 单测直跑）。判据自知（诚实）：
 *  · 模式是**文本级**（相对路径形＋已知代码/文档扩展名族＋正整数行号）——⛔ 装编译器级
 *    诊断格式解析（留档是人读文本，不是结构化诊断）；
 *  · 路径存在性**不预查**（逐颗 stat＝N 枪 RPC——点击落锤的 openSource 链自己会说「读不出」，
 *    ⛔ 为预查养第二套读盘）；
 *  · 与 B23 查找高亮的分工：链接化只吃**非命中段**（命中归 mark 〔查找是当时的主任务〕，
 *    重叠区让路——照实注，⛔ 一颗段两副脸）。
 */

/** 一颗切片：link 非空＝可点段（path 根相对、line 1 基、column 可选 1 基）。 */
export interface OutputLinkSeg {
  text: string;
  link: { path: string; line: number; column?: number } | null;
}

/** 链接模式：路径段（字母/数字/_/.///-——⛔ 空格/中文进路径＝截断到词界，诚实截）＋
 *  扩展名族（Verilog/文档/常见代码）＋:行[:列]（正整数——0/字母不收）。lookbehind 防
 *  把 'foo/bar.v:3' 吃成 'bar.v:3'（左缘不能再是路径字符）。 */
const LINK_RE = /(?<![A-Za-z0-9_.\/-])([A-Za-z0-9_.\/-]+\.(?:v|sv|vh|djs|json|md|txt|toml|xml|yml|yaml|c|h|cpp|cc|rs|py|js|jsx|ts|tsx|css|html)):(\d+)(?::(\d+))?/g;

/** 正整数判（gotoLine 同族——0/负数/带字母＝不收）。 */
const pos = (s: string): number | null => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** 文本 → 链接切片序（text 全段拼接 ≡ 输入——⛔ 丢字/添字）。 */
export function linkifyOutput(text: string): OutputLinkSeg[] {
  const out: OutputLinkSeg[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const line = pos(m[2]);
    if (line === null) continue;
    const column = m[3] !== undefined ? pos(m[3]) : null;
    if (m[3] !== undefined && column === null) continue;
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), link: null });
    out.push({
      text: m[0],
      link: { path: m[1], line, ...(column !== null ? { column } : {}) },
    });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), link: null });
  return out;
}
