// Verilog 轻量解析（模块/实例）——从主仓 src/lib/verilogParse.ts 抽取的核心正则，
// 逐字随迁（R134 片 4：扩展宿主侧为 TreeView 提供解析能力，主仓保留权威版本）。
// R160 四-3：lite 原语表提为 export const（两函数体同源引用；res.parseFile 与主仓两份表并呈差集——
//   ⛔ 三条字面量各抄各的，挂名才是同一把尺）。与主仓分岔（dff 族/tri 族）＝在册 P5 案底，如实并存。
export const VERILOG_LITE_PRIMITIVES: readonly string[] = [
  'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf', 'bufif0', 'bufif1',
  // R160 真机实锤（批1问题E）：⛔ 'add'/'sub'——非 IEEE 1364 原语，撞名模块的例化会被吞（与主仓对齐）。
  'notif0', 'notif1', 'module', 'endmodule', 'input', 'output',
  'inout', 'wire', 'reg', 'assign', 'always', 'initial', 'if', 'else', 'case',
  'endcase', 'begin', 'end', 'posedge', 'negedge', 'parameter', 'localparam',
  // P4（2026-11-07 真实结构批）：generate 族——`generate for (...) begin : gb` 的「generate for (」
  // 两词直连括号恰好中实例形状，旧表没收 ⇒ generate 被静默记成一颗例化模块（真实结构实证）。
  'generate', 'endgenerate', 'genvar',
];

/**
 * 琐事掩码一颗主人（注释＋字符串字面量）：**等长**抹成空格——位置不漂（WithLines 那族的行号吃等长），
 * 内容不进扫描面（字符串里的「module fake (」⛔ 再成模块——P4 实证过它成假模块）。
 * 单趟状态机：行注释抹到换行止／块注释抹到闭合止（**未闭合＝只当那颗 `/` 不是注释头、后面照扫**——
 * 照 JS 正则 `[\s\S]*?\*\/` 必须有闭合的语义，夹具在册钉着）／字符串抹到同行下一颗未转义 `"` 止
 * （Verilog 字符串⛔ 跨行；引号留壳占位，内容抹净）。
 * 三颗消费者（modules/instances/instancesWithLines）同吃这一颗——⛔ 再各写各的抹法。
 */
export function maskVerilogTrivia(source: string): string {
  const a = source.split('');
  const n = a.length;
  let i = 0;
  while (i < n) {
    if (a[i] === '/' && a[i + 1] === '/') {
      a[i] = ' '; a[i + 1] = ' '; i += 2;
      while (i < n && a[i] !== '\n') { a[i] = ' '; i += 1; }
    } else if (a[i] === '/' && a[i + 1] === '*') {
      const close = source.indexOf('*/', i + 2);
      if (close < 0) { i += 1; continue; }   // 未闭合＝没这颗替换（照 JS 正则，夹具在册）
      a[i] = ' '; a[i + 1] = ' '; i += 2;
      while (i < close) { if (a[i] !== '\n') a[i] = ' '; i += 1; }
      a[i] = ' '; a[i + 1] = ' '; i += 2;
    } else if (a[i] === '"') {
      i += 1;
      while (i < n && a[i] !== '"' && a[i] !== '\n') {
        if (a[i] === '\\' && i + 1 < n && a[i + 1] !== '\n') { a[i] = ' '; a[i + 1] = ' '; i += 2; }
        else { a[i] = ' '; i += 1; }
      }
      if (i < n && a[i] === '"') i += 1;
    } else {
      i += 1;
    }
  }
  return a.join('');
}

/** `#(...)` 参数组判据（模块头与例化同一颗）：内容允许**一层**内嵌括号（具名覆盖 `#(.W(16))` 是真实代码
 *  的主流形——旧 `[^)]*` 迈不过第二层括号＝整颗模块/例化静默蒸发，P4 实证）；更深的嵌套
 * （参数默认里函数套函数 `f(g(x))`）＝在册盲区，夹具钉「找不到」⛔ 装作认得出。 */
const PARAM_GROUP = String.raw`#\s*\((?:[^()]|\([^()]*\))*\)\s*`;

export function parseVerilogModules(source: string): string[] {
  const cleaned = maskVerilogTrivia(source);
  const modules: string[] = [];
  const re = new RegExp(String.raw`\bmodule\s+([A-Za-z_][\w$]*)\s*(?:${PARAM_GROUP})?[(;]`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    if (!modules.includes(m[1])) modules.push(m[1]);
  }
  return modules;
}

export function parseVerilogInstances(source: string): string[] {
  const cleaned = maskVerilogTrivia(source);
  const definedModules = new Set(parseVerilogModules(source));
  const primitives = new Set(VERILOG_LITE_PRIMITIVES);
  const instances: string[] = [];
  const re = new RegExp(String.raw`\b([A-Za-z_][\w$]*)\s+(?:${PARAM_GROUP})?([A-Za-z_][\w$]*)\s*(?:\[[^\]]*\]\s*)?\(`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    const mod = m[1];
    if (primitives.has(mod) || definedModules.has(m[2])) continue;
    if (!instances.includes(mod)) instances.push(mod);
  }
  return instances;
}

/**
 * 带行号的实例清单（诊断锚点用）：形状与 parseVerilogInstances 同判据，命中下标折原源 1-based 行号。
 * 掩码＝`maskVerilogTrivia`（等长＝下标与原源逐位对应；注释与字符串同抹——P4 起字符串盲区收编）。
 */
export function parseVerilogInstancesWithLines(source: string): Array<{ name: string; line: number }> {
  const masked = maskVerilogTrivia(source);
  const definedModules = new Set(parseVerilogModules(source));
  const primitives = new Set(VERILOG_LITE_PRIMITIVES);   // P4：与 parseVerilogInstances 同一颗表（旧形这里还有一份手抄件＝各抄各的那一族）
  const seen = new Set<string>();
  const out: Array<{ name: string; line: number }> = [];
  const re = new RegExp(String.raw`\b([A-Za-z_][\w$]*)\s+(?:${PARAM_GROUP})?([A-Za-z_][\w$]*)\s*(?:\[[^\]]*\]\s*)?\(`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked)) !== null) {
    const mod = m[1];
    if (primitives.has(mod) || definedModules.has(m[2]) || seen.has(mod)) continue;
    seen.add(mod);
    out.push({ name: mod, line: source.slice(0, m.index).split('\n').length });
  }
  return out;
}

/* ============ 实例级解析（T4 2026-11-08，层次树真病的修法） ============ */

/** 声明形状精确判（实例级滤臂）：两词直连括号的误判面只有「声明关键字 名字 (」这一族——
 *  module 头（VERILOG_LITE_PRIMITIVES 收）、function/task 声明（本表收，正本
 *  VERILOG_INSTANCES_PRIMITIVES 同族词；lite 原语表是共享面，⛔ 为它加词动全族判据）。
 *  ⚠ 类型级旧臂「实例名 ∈ 本文件已定义模块」（parseVerilogInstances 的 m[2] 滤）是这颗判据的
 *  错位代理：撞名例化 `counter counter(...)` 是**合法实例**，被连坐误杀（前端线复核实锤）。
 *  实例级判据只滤声明关键字，⛔ 株连实例名。 */
const VERILOG_LITE_DECLARATIONS: readonly string[] = ['function', 'endfunction', 'task', 'endtask'];

/** 一颗例化（实例级）：实例名＝行标签唯一键（同作用域实例名唯一）；type＝被例化模块（定义跳转/环守卫用）。 */
export interface VerilogInstanceRow {
  name: string;
  type: string;
  /** 1-based 行号（掩码等长＝与原源逐位对应；点行聚焦/诊断锚点用） */
  line: number;
}

/**
 * 实例级例化清单（⛔ 复用类型级结果——类型级 `!instances.includes(mod)` 按**类型**去重，
 * `ext u0(...); ext u1(...)` 两颗实例被压成一行 ext＝「实例清单冒充类型清单」）。
 * 判据：同 parseVerilogInstances 的两词直连括号形状；滤臂＝声明形状精确判（上注）。
 * 类型级三颗（instances/WithLines）照旧——它们的消费面是**依赖闭包**（撞名例化在
 * 「类型定义在同文件」时被滤＝闭包无害），与实例级显示面分治，⛔ 互相迁就。
 */
export function parseVerilogInstanceRows(source: string): VerilogInstanceRow[] {
  const masked = maskVerilogTrivia(source);
  const skip = new Set<string>([...VERILOG_LITE_PRIMITIVES, ...VERILOG_LITE_DECLARATIONS]);
  const out: VerilogInstanceRow[] = [];
  const re = new RegExp(String.raw`\b([A-Za-z_][\w$]*)\s+(?:${PARAM_GROUP})?([A-Za-z_][\w$]*)\s*(?:\[[^\]]*\]\s*)?\(`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked)) !== null) {
    const type = m[1];
    if (skip.has(type)) continue;
    out.push({ name: m[2], type, line: source.slice(0, m.index).split('\n').length });
  }
  return out;
}

