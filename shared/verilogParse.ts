// AI生成
// verilog 的**正则解析与接口校验域**（卷三十三从 verilog.ts 分离，纯搬家零改语义）。
// 只依赖字符串/正则，不依赖 yosys 运行时；verilog.ts import + re-export 保持外部路径兼容。
// R160 四-3 片0：正本从 src/lib/ 逐字搬进 shared/（扩展宿主 res.parseFile main 栏与主仓同一颗主人，
//   tsconfig include ../shared；旧 src/lib/verilogParse.ts 留 re-export 桩）。增量只三处：
//   parseModulePorts 转 export；两份原语跳表提为模块级 export const——⛔ 收敛两表的分岔
//   （dff 一族在 instances 表跳、instantiations 表不跳＝在册 P5 案底，行为逐字保留，只把表挂出来）。
// P4-main（2026-11-07）：琐事掩码吃 lite 那一颗主人（方向如实：lite 从本档抽出去过，掩码是后长的——
//   ⛔ 为本批倒方向抄一份）；字符串里的「mod u1 (」⛔ 再成假例化（实证）；实例数组 `[range]` 段上桌；
//   parseModulePorts 的 # 组一层内嵌（嵌套参数头旧形让整颗模块的端口表静默蒸发）。
import { maskVerilogTrivia } from './verilogParseLite';

/** 两份原语跳表（R160 四-3 挂名 export 供 res.parseFile 并呈差集；⛔ 在此裁决谁对谁错——分岔＝P5 案底）。 */
export const VERILOG_INSTANCES_PRIMITIVES: readonly string[] = [
    'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf', 'bufif0', 'bufif1',
    // R160 真机实锤（批1问题E）：'add'/'sub' ⛔ 列——IEEE 1364 没有这两颗原语（算术是 +/- 运算符），
    //   列了＝用户拿 add/sub 当模块名时例化永不被识别（与 parseInstantiations 的裁决对齐）。
    'notif0', 'notif1', 'dff', 'dffs', 'dffe', 'dlatch', 'adffe',
    'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'assign',
    'always', 'initial', 'if', 'else', 'case', 'endcase', 'begin', 'end',
    'posedge', 'negedge', 'parameter', 'localparam', 'function', 'endfunction',
    'task', 'endtask', 'generate', 'endgenerate', 'for', 'while', 'integer',
    'signed', 'supply0', 'supply1', 'tri', 'tri0', 'tri1', 'wand', 'wor',
    'specify', 'endspecify', 'defparam', 'genvar',
];
export const VERILOG_INSTANTIATIONS_PRIMITIVES: readonly string[] = [
    'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf', 'bufif0', 'bufif1',
    'notif0', 'notif1',
    // ⚠ 这里刻意**不列** dff / dffe / dffs / dlatch / adffe：IEEE 1364 没有这些原语，
    // yosys 也不认（除非用户自己 `primitive dff(...)` 声明）。把它们当原语跳过，
    // 门级网表里的未声明单元就会一路走到 callMain，撞成不可捕获的 wasm abort。
    'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'assign',
    'always', 'initial', 'if', 'else', 'case', 'endcase', 'begin', 'end',
    'posedge', 'negedge', 'parameter', 'localparam', 'function', 'endfunction',
    'task', 'endtask', 'generate', 'endgenerate', 'for', 'while', 'integer',
    'signed', 'supply0', 'supply1', 'genvar',
];

/**
 * Parse Verilog source to extract module names.
 * Returns deduplicated array of module names found in the source.
 */
export function parseVerilogModules(source: string): string[] {
  const modules: string[] = [];
  // Match: module name (params) (ports) ; ... endmodule
  // Also match: module name #(params) (ports) ;
  const pattern = /^\s*module\s+(\w+)\s*[#(;]/gm;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    modules.push(match[1]);
  }
  return [...new Set(modules)];
}

/**
 * Parse Verilog source to extract module instantiations.
 * Returns deduplicated array of module names that are instantiated (not defined).
 * Handles multi-line instantiations, parameterized modules, and nested parentheses.
 */
export function parseVerilogInstances(source: string): string[] {
  const definedModules = new Set(parseVerilogModules(source));
  const instances: string[] = [];

  // Primitives and keywords to skip（表体逐字提为 VERILOG_INSTANCES_PRIMITIVES，行为零改动）
  const primitives = new Set(VERILOG_INSTANCES_PRIMITIVES);

  // Step 1: 注释＋字符串同抹（maskVerilogTrivia 一颗主人——P4-main：字符串里的「mod u1 (」⛔ 再成假例化）
  let cleaned = maskVerilogTrivia(source);

  // Step 2: Collapse whitespace (but preserve structure)
  cleaned = cleaned.replace(/\s+/g, ' ');

  // Step 3: Match module instantiations
  // Pattern: module_name [optional #(...params)] instance_name [optional [range]] (...ports)
  // P4-main：实例数组 `[range]` 段上桌（`slice u [3:0] (...)` 旧形静默丢整排）。
  const instPattern = /(\w+)\s+(?:#\s*\([^)]*(?:\([^)]*\)[^)]*)*\)\s+)?(\w+)\s*(?:\[[^\]]*\]\s*)?\(/g;
  let match;
  while ((match = instPattern.exec(cleaned)) !== null) {
    const moduleName = match[1];
    if (!primitives.has(moduleName.toLowerCase()) && !definedModules.has(moduleName)) {
      instances.push(moduleName);
    }
  }

  // Step 4: Also try original source for multi-line instantiations
  // The cleaned version may have collapsed lines that were multi-line instantiations
  // We scan the original source line-by-line for module_name instance_name patterns
  // （P4-main：逐行吃**掩码后**的原文——注释/字符串已在主人那里抹净，行号逐位对齐（等长抹）；
  //   旧形这里还各抹一遍行尾注释＝死码，摘）
  const lines = maskVerilogTrivia(source).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Match: module_name instance_name ( or module_name #(...) instance_name (
    // Handle multiple lines: if line ends with a module name, next line might be the instance
    const inlineMatch = line.match(/^\s*(\w+)\s+(?:#\s*\(.*\)\s+)?(\w+)\s*(?:\[[^\]]*\]\s*)?\(/);
    if (inlineMatch) {
      const moduleName = inlineMatch[1];
      if (!primitives.has(moduleName.toLowerCase()) && !definedModules.has(moduleName)) {
        instances.push(moduleName);
      }
    } else {
      // Check if this line is just a module name (continuation on next line)
      const soloModule = line.match(/^\s*(\w+)\s*$/);
      if (soloModule && i + 1 < lines.length) {
        const moduleName = soloModule[1];
        if (!primitives.has(moduleName.toLowerCase()) && !definedModules.has(moduleName)) {
          const nextLine = lines[i + 1].trim();
          // Check if next line looks like an instance declaration（P4-main：实例数组段同认）
          if (nextLine.match(/^\s*(?:#\s*\(.*\)\s+)?(\w+)\s*(?:\[[^\]]*\]\s*)?\(/)) {
            instances.push(moduleName);
          }
        }
      }
    }
  }

  return [...new Set(instances)];
}

// ============ Port Interface Validation ============

/** Information about a single port */
interface PortInfo {
  name: string;
  direction: 'input' | 'output' | 'inout';
  width: number; // bit width (1 for scalar)
  isSigned: boolean;
}

/** Information about a module definition */
interface ModuleDefInfo {
  name: string;
  ports: PortInfo[];
  fileName: string;
}

/** Information about a port connection in an instantiation */
interface PortConnection {
  portName: string;
  connectedExpr: string;
}

/** Information about a module instantiation */
interface InstanceInfo {
  instanceName: string;
  moduleName: string;
  ports: PortConnection[];
  fileName: string;
  lineNumber: number;
}

/** A validation error */
export interface ValidationError {
  message: string;
  fileName: string;
  moduleName: string;
  instanceName: string;
  detail: string;
  /**
   * 这条错误在源码里的 1 起行号。**结构化**字段，不再要消费方从 `detail` 文案里正则回捞
   * （旧形状下四条同模块实例全显示第 8 行，见 r80 读数）。文件级错误（重复定义）给不出
   * 具体行 ⇒ 明确 `null`，不许塞个 1 冒充"就在第一行"。
   */
  line: number | null;
}

/**
 * Parse port declarations from a module definition.
 * Handles both ANSI-style (inline) and non-ANSI-style port declarations.
 */
export function parseModulePorts(source: string): Map<string, ModuleDefInfo> {
  const modules = new Map<string, ModuleDefInfo>();

  // Match module definitions with ANSI-style ports:
  // module name (input [width] port1, output [width] port2, ...);
  // P4-main：模块头 # 组一层内嵌（与 parseVerilogInstances 同判据）——`#(parameter D=(1+2))` 那族旧形
  // 让整颗模块的端口表静默蒸发（实证：ports keys 直接缺这颗模块）。
  // 2026-11-07 真机旅程实锤：无端口模块 `module adder; endmodule`（合法 Verilog）旧形要求
  // 端口括号组 ⇒ 整颗定义蒸发 ⇒ validateModuleInterfaces 假阳性「模块 'adder' 未定义」拦死编译。
  // 端口组改为可选（缺省＝零端口），与 parseVerilogModules 的 `\s*[#(;]` 判据同权。
  const modulePattern = /^\s*module\s+(\w+)\s*(?:#\s*\([^)]*(?:\([^)]*\)[^)]*)*\)\s*)?(?:\(([\s\S]*?)\)\s*)?;/gm;
  let match;

  while ((match = modulePattern.exec(source)) !== null) {
    const moduleName = match[1];
    const portList = match[2];
    const ports: PortInfo[] = [];

    // R160 真机实锤（批1问题G）：旧正则只抓 direction 后**第一个**名字——`input a, b` 的 b、
    //   `input d0, d1, s` 的 d1/s 全丢 ⇒ 假阳性「端口不存在」拦死编译。最常见 ANSI 风格直接坏。
    //   新法：按方向关键词切段，段内逗号逐项收（每项=可选类型/宽度+结尾名）。
    const segs: Array<{ dir: 'input' | 'output' | 'inout'; text: string }> = [];
    const dirRe = /\b(input|output|inout)\b/gi;
    let dm: RegExpExecArray | null; let segEnd = 0; let curDir: 'input' | 'output' | 'inout' | null = null;
    while ((dm = dirRe.exec(portList)) !== null) {
      if (curDir) segs.push({ dir: curDir, text: portList.slice(segEnd, dm.index) });
      curDir = dm[1].toLowerCase() as 'input' | 'output' | 'inout';
      segEnd = dm.index + dm[0].length;
    }
    if (curDir) segs.push({ dir: curDir, text: portList.slice(segEnd) });

    for (const seg of segs) {
      for (const raw of seg.text.split(',')) {
        const item = raw.trim();
        if (!item) continue;
        // 类型关键词可出现在宽度前后（`reg [7:0] x` / `[7:0] wire x`）；名字恒在项尾
        const m = item.match(/^(?:(?:reg|wire|logic|signed)\s+)*(?:\[([^\]]+)\s*:\s*([^\]]+)\]\s*)?(?:(?:reg|wire|logic|signed)\s+)*(\w+)\s*$/);
        if (!m) continue;
        const msbStr = m[1] || undefined;
        const lsbStr = m[2] || undefined;
        const name = m[3];
        const msbNum = msbStr ? parseInt(msbStr, 10) : NaN;
        const lsbNum = lsbStr ? parseInt(lsbStr, 10) : NaN;
        const width = (!isNaN(msbNum) && !isNaN(lsbNum)) ? Math.abs(msbNum - lsbNum) + 1 : 1;
        const isSigned = /signed/i.test(item);
        ports.push({ name, direction: seg.dir, width, isSigned });
      }
    }

    modules.set(moduleName, { name: moduleName, ports, fileName: '' });
  }

  return modules;
}

/**
 * Parse module instantiations with their port connections from a Verilog source.
 * Returns InstanceInfo for each non-primitive, non-self-defined instantiation.
 */
/**
 * 一遍扫描：去掉注释、把连续空白折成一个空格，并产出 `srcIdx` ——
 * `srcIdx[i]` = 折叠后第 i 个字符在**原源码**里的下标。
 *
 * 有了这张表，任何在折叠文本上的匹配位置都能换算回真实的行列，
 * 不必再用 `indexOf(模块名)` 这种"只能命中第一处"的估法。
 */
function cleanVerilogWithMap(source: string): { text: string; srcIdx: number[] } {
  // P4-main：注释＋字符串先在主人那里抹净（等长⇒下标不漂），本颗只剩折叠空白＋记下标
  //（旧形在这里自抹注释＝第二套判据；字符串从没抹过＝「mod u1 (」成假例化的路）。
  const masked = maskVerilogTrivia(source);
  let out = '';
  const srcIdx: number[] = [];
  let i = 0;
  const isSpace = (c: string) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';
  while (i < masked.length) {
    if (isSpace(masked[i])) {                      // 连续空白 → 一个空格，映射指向这段空白起点
      const start = i;
      while (i < masked.length && isSpace(masked[i])) i++;
      out += ' '; srcIdx.push(start);
      continue;
    }
    out += masked[i]; srcIdx.push(i);
    i++;
  }
  return { text: out, srcIdx };
}

/** 源码下标 → 1 起的行号 */
function lineAt(source: string, pos: number): number {
  let line = 1;
  for (let i = 0; i < pos && i < source.length; i++) if (source[i] === '\n') line++;
  return line;
}

export function parseInstantiations(source: string): InstanceInfo[] {
  const definedModules = new Set(parseVerilogModules(source));
  const primitives = new Set(VERILOG_INSTANTIATIONS_PRIMITIVES); // 表体提至文件头（逐字同文）

  const instances: InstanceInfo[] = [];

  // 去注释 + 折叠空白，但**同时记下每个字符来自源码的哪个下标**。
  // 为什么不能再像以前那样只留一个字符串：实例正则是在折叠过的文本上 exec 的，
  // `match.index` 于是回不到源码 ⇒ 旧实现只能 `source.indexOf(moduleName)` 估行，
  // 同一个模块的多个实例必然拿到**同一个行号**（r80 实测：test_counter.v 四条
  // "模块 dff 未定义"全显示第 8 行，而 d0-d3 真身在 8/9/10/11 行）。
  const { text: cleaned, srcIdx } = cleanVerilogWithMap(source);

  // Match: module_name instance_name ( .port1(expr1), .port2(expr2) );
  // Also handles: module_name #(.param(val)) instance_name ( .port1(expr1) );
  // P4-main：实例数组 `[range]` 段（`slice u [3:0] (...)`）。
  // Use a more flexible pattern that doesn't require ^
  const instPattern = /(\w+)\s+(?:#\s*\([^)]*(?:\([^)]*\)[^)]*)*\)\s+)?(\w+)\s*(?:\[[^\]]*\]\s*)?\(([\s\S]*?)\)\s*;/g;
  let match;

  while ((match = instPattern.exec(cleaned)) !== null) {
    const moduleName = match[1];
    const instanceName = match[2];
    const portList = match[3];

    if (primitives.has(moduleName.toLowerCase()) || definedModules.has(moduleName)) {
      continue;
    }

    const ports: PortConnection[] = [];

    // Parse port connections: .portName(expr), .portName(expr)
    // Handle nested parens in expressions like .port(func(a, b))
    const portConnPattern = /\.(\w+)\s*\(\s*/g;
    let connMatch;

    while ((connMatch = portConnPattern.exec(portList)) !== null) {
      const portName = connMatch[1];
      const startIdx = connMatch.index + connMatch[0].length;
      let depth = 1;
      let endIdx = startIdx;

      // Find matching closing paren
      while (endIdx < portList.length && depth > 0) {
        if (portList[endIdx] === '(') depth++;
        else if (portList[endIdx] === ')') depth--;
        endIdx++;
      }

      const connectedExpr = portList.slice(startIdx, endIdx - 1).trim();
      ports.push({ portName, connectedExpr });
    }

    // 行号：拿**这次匹配**在折叠文本里的起点，经 srcIdx 换算回源码，再数换行符。
    // 正则的第一个捕获组就是模块名、且它总是出现在 match[0] 开头，所以 match.index 直接可用。
    const srcPos = srcIdx[match.index] ?? 0;
    const origLineNum = lineAt(source, srcPos);

    instances.push({
      instanceName,
      moduleName,
      ports,
      fileName: '',
      lineNumber: origLineNum,
    });
  }

  return instances;
}

/**
 * Validate module interfaces before compilation.
 * Checks that instantiated modules have matching port declarations.
 * Returns array of validation errors (empty if valid).
 */
export function validateModuleInterfaces(
  files: { name: string; content: string }[]
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Step 1: Collect all module definitions across all files
  const allModules = new Map<string, ModuleDefInfo>();
  for (const file of files) {
    const modules = parseModulePorts(file.content);
    for (const [name, info] of modules) {
      info.fileName = file.name;
      // Merge: if module already defined (duplicate), warn
      if (allModules.has(name)) {
        errors.push({
          message: `模块 '${name}' 在多个文件中重复定义`,
          fileName: file.name,
          moduleName: name,
          instanceName: '',
          line: null,
          detail: `模块 '${name}' 已在文件 '${allModules.get(name)!.fileName}' 中定义，在文件 '${file.name}' 中重复定义`,
        });
      } else {
        allModules.set(name, { ...info, fileName: file.name });
      }
    }
  }

  // Step 2: Parse all instantiations and validate
  for (const file of files) {
    const instances = parseInstantiations(file.content);

    for (const inst of instances) {
      const def = allModules.get(inst.moduleName);

      if (!def) {
        // Module definition not found in any file
        errors.push({
          message: `模块 '${inst.moduleName}' 未定义`,
          fileName: file.name,
          moduleName: inst.moduleName,
          instanceName: inst.instanceName,
          line: inst.lineNumber,
          detail: `实例 '${inst.instanceName}' (第${inst.lineNumber}行) 引用了模块 '${inst.moduleName}'，但该模块未在任何已导入文件中定义。请导入定义该模块的文件或手动绑定。`,
        });
        continue;
      }

      // 端口表为空 ≠ 所有端口都不存在：非 ANSI 风格（`module m(a, b); input a; input b;`）
      // 与真无端口模块都解析成空表（parseModulePorts 只收 ANSI 头，这是 shared 夹具在册口径，
      // 与 Rust 镜像成对判据共同钉住）。拿"空表"当依据去判「端口不存在／未连接」＝把合法
      // 源码假阳性拦死在编译前（真机形：module adder(a,b,s); input a,b; output s; 每个连接
      // 都被报成「端口不存在」）。
      // 这一档不拦——让 yosys 自己判（它认得非 ANSI，真写错也会在综合期报出来）。
      if (def.ports.length === 0) continue;

      // Check port connections
      const defPortNames = new Set(def.ports.map((p) => p.name));
      const instPortNames = new Set(inst.ports.map((p) => p.portName));

      // Check for connected ports that don't exist in definition
      for (const conn of inst.ports) {
        if (!defPortNames.has(conn.portName)) {
          errors.push({
            message: `端口 '${conn.portName}' 在模块 '${inst.moduleName}' 中不存在`,
            fileName: file.name,
            moduleName: inst.moduleName,
            instanceName: inst.instanceName,
            line: inst.lineNumber,
            detail: `实例 '${inst.instanceName}' (第${inst.lineNumber}行) 连接了端口 '${conn.portName}'，但模块 '${inst.moduleName}' (定义于 '${def.fileName}') 没有此端口。可用端口: ${def.ports.map((p) => p.name).join(', ')}`,
          });
        }
      }

      // Check for required ports that are not connected
      if (def.ports.length > 0 && inst.ports.length > 0) {
        for (const defPort of def.ports) {
          if (!instPortNames.has(defPort.name)) {
            errors.push({
              message: `端口 '${defPort.name}' 未连接`,
              fileName: file.name,
              moduleName: inst.moduleName,
              instanceName: inst.instanceName,
              line: inst.lineNumber,
              detail: `实例 '${inst.instanceName}' (第${inst.lineNumber}行) 未连接模块 '${inst.moduleName}' 的端口 '${defPort.name}' (${defPort.direction}, ${defPort.width}位)。请添加 .${defPort.name}(signal) 连接。`,
            });
          }
        }
      }

      // Check port width compatibility (basic check)
      for (const conn of inst.ports) {
        const defPort = def.ports.find((p) => p.name === conn.portName);
        if (defPort) {
          // Try to detect width of the connected expression
          const exprWidth = estimateExpressionWidth(conn.connectedExpr);
          // §7-9-4 在案口径（⛔ 为它改判据）：参数化位宽 `[WIDTH-1:0]` 在 parseModulePorts 里
          // parseInt 得 NaN → width 折 1 ⇒ `defPort.width > 1` 前置让参数化位宽端口**静默免检**
          // （无假阳性、真阴性漏检——启发式口径）。要分辨「真 1 位」vs「参数化」得给
          // ModuleDefInfo 保留 paramWidth 标记，那是形状改动，本项 P3 ⛔ 顺手带。
          if (exprWidth > 0 && defPort.width > 1 && exprWidth !== defPort.width) {
            errors.push({
              message: `端口 '${conn.portName}' 宽度不匹配`,
              fileName: file.name,
              moduleName: inst.moduleName,
              instanceName: inst.instanceName,
              line: inst.lineNumber,
              detail: `实例 '${inst.instanceName}' (第${inst.lineNumber}行) 端口 '${conn.portName}' 宽度不匹配: 模块 ${inst.moduleName} 期望 ${defPort.width}位，实际连接表达式宽度为 ${exprWidth}位`,
            });
          }
        }
      }
    }
  }

  return errors;
}

/**
 * Estimate the bit width of a Verilog expression.
 * Returns 0 if unable to determine.
 */
function estimateExpressionWidth(expr: string): number {
  if (!expr) return 0;

  // Handle replication: {N{expr}} —— 必须**先于**拼接判：`{2{4'b0}}` 也以 `{` 开头、以 `}`
  // 结尾，旧顺序让拼接分支先吃掉它（split(',') 只剩一项，递归上去宽度算 0）⇒ 复制分支
  // 永远不可达，宽度校验对复制表达式静默失效。
  const replMatch = expr.match(/^\s*\{(\d+)\s*\{([\s\S]*)\}\s*\}\s*$/);
  if (replMatch) {
    const inner = estimateExpressionWidth(replMatch[2]);
    return inner > 0 ? parseInt(replMatch[1], 10) * inner : 0;
  }

  // Handle concatenation: {a, b, c}
  if (expr.startsWith('{') && expr.endsWith('}')) {
    const inner = expr.slice(1, -1);
    const parts = inner.split(',').map((s) => s.trim());
    let total = 0;
    for (const part of parts) {
      const w = estimateExpressionWidth(part);
      if (w === 0) return 0;
      total += w;
    }
    return total;
  }

  // Handle bit select: expr[msb:lsb] or expr[bit]
  const selMatch = expr.match(/\[(\d+)\s*:\s*(\d+)\]$/);
  if (selMatch) {
    return Math.abs(parseInt(selMatch[1], 10) - parseInt(selMatch[2], 10)) + 1;
  }

  // Handle single bit select: expr[N]
  const bitMatch = expr.match(/\[(\d+)\]$/);
  if (bitMatch) {
    return 1;
  }

  // Handle numeric literals: N'b..., N'd..., N'h...
  const numMatch = expr.match(/^\s*(\d+)\s*'/);
  if (numMatch) {
    return parseInt(numMatch[1], 10);
  }

  // Handle constants: 1'b0, 1'b1
  if (/^\s*1\s*'\s*b[01]\s*$/.test(expr)) return 1;

  // Unknown: return 0
  return 0;
}

/** 剥 UTF-8 BOM + CRLF 归一（见 compileVerilog 写虚拟文件处的说明） */
export function stripBom(text: string): string {
  return String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}