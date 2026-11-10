// ============================================================================
// 「哪些文件算编译域（Verilog 源码）、哪些算沙盒域（电路文档）」——**两颗壳共用的那一颗主人**。
//
// 为什么搬到 `shared/`（R164）：这套判据原本只住在扩展侧（`projectStore.ts` 的两行常量 +
// `verilogDomain.ts` 的纯谓词），而**编译闭包引擎**现在也要吃它（同一套"什么算源文件/怎么剥域扩展名"）。
// 引擎搬到 `shared/` 之后，桌面壳的 webview 侧才能用**同一颗**引擎；把谓词留在扩展侧就会逼出第二份实现
// ——那正是本项目反复登记的"两壳同源只覆盖一半"那一族（PRODUCT_FORM §4#14）。
//
// 这颗文件⛔ 任何 vscode/node API：只有字符串与数组（`Uri` 那半留在 `extension/src/verilogDomain.ts`）。
// 历史与"为什么只许一处"见该文件与本目录 `verilogDomain` 的旧注（X8 那一族的根就是各处写死 `**/*.v`）。
// ============================================================================

/** 编译域扩展名（⚠ 域界的唯一声明处；改这里＝两块树、watcher、编译闭包、绑定门槛一起跟上） */
export const VERILOG_EXT = ['v', 'sv', 'vh'];
/** 沙盒电路文档的扩展名（片 4-C1 起 `.djs` 是工作区里的真文档，运行时主人就是盘上那份） */
export const SANDBOX_EXT = ['djs'];
/** 旧版部件档（R37 起只读，但绑定表里的旧值⛔ 判废 ⇒ 谓词仍认它） */
export const LEGACY_PART_EXT = 'gate';

/**
 * 宿主文件桥单颗文件的字节帽（R164 `readSource`）。
 * 为什么要有数而不是"能读多少算多少"：这条通道把正文当 **JSON 字符串**送进 webview，
 * 一顶大帽（误指的日志/备份/二进制）会当场冻住整颗画布，而画布⛔ 报得出发生了什么。
 * 2 MiB 对 Verilog 源码是宽裕的（本仓最大的 .v 远在此下），超了就是"指错了档"，喊出来比吞下去好。
 * ⚠ Rust 侧 `src-tauri/src/protocol.rs::SOURCE_READ_CAP_BYTES` 必须是同一个数——漂移闸⑩钉。
 */
export const SOURCE_READ_CAP_BYTES = 2 * 1024 * 1024;

/** '/' 分隔相对名（或已归一的分隔符路径）→ 末段名字 */
export const baseName = (rel: string) => {
  const i = rel.lastIndexOf('/');
  return i < 0 ? rel : rel.slice(i + 1);
};

/** 名字（'/' 分隔的相对名 **或** 已归一分隔符的 fsPath）→ 小写扩展名，无扩展回空串 */
export const extOf = (rel: string) => {
  const b = baseName(rel);
  const i = b.lastIndexOf('.');
  return i < 0 ? '' : b.slice(i + 1).toLowerCase();
};

/** 归一 Windows 反斜杠（域界全部按 '/' 口径判） */
const norm = (s: string) => String(s || '').replace(/\\/g, '/');

/** 这条路径是不是编译域的文件（层次树的活动编辑器门槛、编译入口门槛、闭包里的绑定值都问这一颗） */
export function isVerilogPath(fsPath: string): boolean {
  return VERILOG_EXT.includes(extOf(norm(fsPath)));
}

/** 这条路径是不是沙盒域的电路文档（`.djs`） */
export function isSandboxPath(fsPath: string): boolean {
  return SANDBOX_EXT.includes(extOf(norm(fsPath)));
}

/**
 * 能不能承载绑定（三处右键门槛、保存重编译、绑定面板入口都问这一颗）。
 * ⚠ 历史上这里分三处各写一遍 `/\.(v|sv|djs)$/i`：域界加一颗 `.vh` 就要改三遍，少改一遍＝同一动作三种答案。
 */
export function isBindablePath(fsPath: string): boolean { return isVerilogPath(fsPath) || isSandboxPath(fsPath); }

/**
 * 宿主桥"单文件读腿"的分流域（bridgeReadSource 侧）＝编译域 ∪ 沙盒域 ∪ 旧版 `.gate`。
 * 解耦批：这里曾住过 IdeShell.readDisk 的一句私有 `/\.(djs|gate)$/i` 正则——域界的第四份
 * 散抄（本文件头注自白的"分三处各写一遍"病同款）；收编归位后壳只问主人。
 * 与 isBindingTargetValue 同集不同义：那颗答"能不能承载绑定"，这颗答"读走私域真源还是
 * 任意文本通道"——写侧配套＝isBindablePath（`.gate` 只读不写，R37 案在册）。
 */
export function isDomainBridgePath(fsPath: string): boolean {
  return isBindablePath(fsPath) || extOf(norm(fsPath)) === LEGACY_PART_EXT;
}

/** 合法的**绑定目标值**：可绑定文件 ∪ 旧版 `.gate` 部件档 */
export function isBindingTargetValue(value: string): boolean {
  return isBindablePath(value) || extOf(norm(value)) === LEGACY_PART_EXT;
}

/**
 * 剥掉编译域扩展名：`adder.v`/`adder.sv`/`adder.vh` → `adder`；无域扩展原名返回。
 * ⚠ 这里曾经有两处手写的 `/\.sv?$/`，那颗**读反了**（`.` + `s` + 可选 `v`）：只剥得掉 `.sv`（连 `.s` 都剥），
 *   对 `.v` 原样返回 ⇒ `topModule` 兜底名给成 `top.v`（yosys 报"找不到顶层"）、
 *   `bindings.complete` 的查表键带 `.v` ⇒ 对 `.v` 工程一颗也撞不上（静默零补全）。两处实测过。
 */
export function stripVerilogExt(name: string): string {
  const s = norm(name);
  const ext = extOf(s);
  return ext && VERILOG_EXT.includes(ext) ? s.slice(0, s.lastIndexOf('.')) : s;
}

/** watcher 的那一排 glob 由这一颗主人生成（宿主侧⛔ 再自己列扩展名） */
export function watcherGlobs(extra: string[] = []): string[] {
  return [...VERILOG_EXT, ...SANDBOX_EXT].map((e) => `**/*.${e}`).concat(extra);
}
