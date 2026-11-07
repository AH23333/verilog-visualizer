/**
 * UI 拉齐批 B18：转到符号（Ctrl+Shift+O 的 Monaco quickOutline）——**大纲行 → Monaco 符号**的映射算子
 * （纯逻辑，⛔ Monaco/React 依赖，node 单测直跑）。
 *
 * 数据链：Monaco documentSymbolProvider（IdeShell loadMonaco 注册一次，verilog/systemverilog 两语言同颗）
 *   → outlineVerilog 模块清单（B6a 解析器同一颗——⛔ 第二份正则）
 *   → 本算子折成 Monaco DocumentSymbol 形（kind 由调用方传 monaco.SymbolKind.Module——
 *     ⛔ 这里硬编枚举值＝Monaco 升版改序号时静默错位）。
 * range 口径（照 Monaco 契约，⛔ 自发明）：
 *   · range＝声明**整行**（1..行尾——模块体的真范围要解析 endmodule 配对，大纲解析自知边界
 *     只认声明行〔outline.ts 头注〕，整行是诚实最大面）；
 *   · selectionRange＝**模块名子段**（quickOutline 选中/跳转落点——行内 indexOf 定位；
 *     行文本缺席（行号超界＝模型与解析不同步的脏态）＝落整行头，⛔ 编列号）。
 */
import type { OutlineRow } from './outline';

/** Monaco IRange 的鸭子形（⛔ import monaco 类型进纯层）。 */
export interface Range4 { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }

/** 一颗符号（Monaco DocumentSymbol 的最小消费形——kind 数值由调用方按 sKind 映射注入）。 */
export interface SymbolRow { name: string; detail: string; sKind: OutlineRow['kind']; range: Range4; selectionRange: Range4 }

/** 大纲行 → 符号（lineText＝按 1 基行号取行文本的访问器——取不到＝null〔脏态，落整行头〕）。 */
export function symbolsFromOutline(rows: readonly OutlineRow[], lineText: (line: number) => string | null): SymbolRow[] {
  const out: SymbolRow[] = [];
  for (const r of rows) {
    const text = lineText(r.line);
    const lineEnd = text === null ? 1 : text.length + 1;
    const range: Range4 = { startLineNumber: r.line, startColumn: 1, endLineNumber: r.line, endColumn: Math.max(1, lineEnd) };
    let selectionRange: Range4 = { startLineNumber: r.line, startColumn: 1, endLineNumber: r.line, endColumn: 2 };
    if (text !== null) {
      const at = text.indexOf(r.name);
      if (at >= 0) {
        selectionRange = { startLineNumber: r.line, startColumn: at + 1, endLineNumber: r.line, endColumn: at + 1 + r.name.length };
      }
    }
    out.push({ name: r.name, detail: r.kind, sKind: r.kind, range, selectionRange });
  }
  return out;
}
