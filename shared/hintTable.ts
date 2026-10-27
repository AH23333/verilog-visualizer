// R305／#197 ⑤：拒单兜底 hint 的那颗名册的**扩展壳读者**（桌面那一侧＝`gates.rs::hint_for`，
// 同吃 `hintTable.json` 那份——一份主人两壳读，⛔ 各写一套）。语义＝下限兜底：各闸自己那句
// 更具体的照旧优先，这里只补「ToolError 没带 hint」那一支——桌面同一支走 errf fold 头恒补
// （protocol.rs:63），扩展壳 mcpBridge 的信封此前 `...(e.hint ? { hint } : {})`＝没带的码
// 整颗缺席，同一颗拒单两壳两种读法。
import table from './hintTable.json';

export function hintForCode(code: string): string {
  const t = table as Record<string, string>;
  return t[code] ?? t._default ?? '';
}
