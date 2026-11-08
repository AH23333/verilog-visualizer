/**
 * 项目目录的后端（Extension Host 侧），与当年 Rust 后端那 14 颗命令**逐条对齐**
 * （`src-tauri/` 已于 R138 整条删除，那套语义靠本文件的单测守住）。
 *
 * 为什么写成"只依赖一个注入的 fs 接口"：这样路径规则与目录树扫描这两件最容易出事的事
 * 能在无头单测里判（`tests/unit/vscodeShell.test.ts` 的「项目目录后端」那一组拿一份内存假 fs），
 * ⛔ 只在真实 VS Code 里手点一遍——那等于把安全边界交给手感。
 *
 * 三条与 Rust 版一致的形状（改了任何一条，两个宿主的文件行为就会分岔）：
 *  1. `sanitizeRel` 拒绝对对路径与 `..` 段（防穿越）；
 *  2. 目录树**按扩展名分两颗**：Verilog 那份只上报 `.v/.sv/.vh`（`listTree`），沙盒 `.djs` 走 `listSandboxTree`
 *     ——两半⛔ 合成一颗表：编译域那份的每一颗都会被当**源码**读（模块树/层次树/`scanDefs` 逐文件
 *     `parseVerilogModules`），电路 JSON 混进去＝一片垃圾模块名；
 *     名字都是**相对项目根、用 '/' 分隔**（片 4-C1 起 `.djs` 的运行时主人就是盘上那份文档，
 *     localStorage 只剩"旧档迁移源"一个身份——见 `src/canvas/legacyMigration.ts`）；
 *  3.（R193 更正）旧版这颗第 3 条写的是"配置文件缺失＝抛错（前端 projectConfigStore 靠这颗走默认值）"——
 *     现读**不成立**：前端那份 store 自己读自己的盘，与本档无关；本档的 readConfig/saveConfig 生产零调用，
 *     已连 readFile（第三颗禁裸抛豁免的宿主）一起摘除（#112 的裁决＝摘不接，账见 PRODUCT_FORM 8T）。
 */

export interface FsLike {
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  /** 目录不存在则逐级创建 */
  createDir(path: string): Promise<void>;
  /** recursive=true 时连子树一起删 */
  remove(path: string, recursive: boolean): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  stat(path: string): Promise<{ type: 'file' | 'dir'; size: number; mtimeMs: number } | null>;
  /** 真宿主的 readDirectory 带 SymbolicLink 位 ⇒ 适配层把它折成 'link'（collect 对目录软链整支跳过防环） */
  readDir(path: string): Promise<Array<{ name: string; type: 'file' | 'dir' | 'link' }>>;
}

/**
 * 两颗表的域界。⚠ 声明处已上移到 `shared/verilogDomain.ts`（R164：编译闭包引擎也要吃同一套判据，
 * 而引擎⛔ 依赖 vscode），这里只做 re-export——"哪些扩展算哪个域"仍然只有一处能决定。
 */
export { VERILOG_EXT, SANDBOX_EXT, extOf } from '../../shared/verilogDomain';
import { extOf, VERILOG_EXT, SANDBOX_EXT } from '../../shared/verilogDomain';
import { ToolError } from './toolRegistry';   // 这条 import 与 `toolRegistry → apiAudit → dispatch → 本档` 构成环；环上是惰性的（两边都只在函数体里读对方，模块体内⛔ 取值），esbuild 与 vitest 两侧本轮各验一次
// CONFIG_FILE（'verilog-viz.config.json'）随 readConfig/saveConfig 两颗死方法同摘（R193/#112）——
// 工程配置的正主是 .vv/ 那一族（CONFIG_PROTOCOL 三域定界），这颗孤儿常量留在册＝下一位又当"有条通道"。

/**
 * 目录树扫描⛔ 进这两类目录：`node_modules`（依赖树里那颗 `.v` 是别人的东西）与**任何点开头目录**
 * （`.git`、`.vscode`、`.venv`……）。
 * 这条规则是**片 3 换轨带来的**：项目根从"我们自己的 `project_files` 目录"变成"用户打开的那个文件夹"，
 * 一次 `refresh()` 就可能落在一整仓代码上；旧家⛔ 会有这问题 ⇒ ⛔ 把它当成 Rust 版的老规矩照抄。
 * 判据在 `tests/unit/vscodeShell.test.ts`「项目目录后端」那一组（同名但⛔ 点开头的目录必须仍上报）。
 */
const shouldSkipDir = (name: string) => name === 'node_modules' || name.startsWith('.');

/** Unicode **Cf（格式）类**字符表（隐形墨那族——ZWSP／RLO／BOM／软连字符…）。
 *  区间照 Unicode 名录抄（与桌面 `is_format_char` 同一份——⛔ 自己发明）。RT-12 的判官。 */
const FORMAT_CHAR_RE = /[­؀-؅؜۝܏࣢ᢎ​-‏‪-‮⁠-⁤⁦-⁯﻿￹-￻\u{110BD}\u{110CD}\u{13430}-\u{13438}\u{1B173}-\u{1B17A}\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0001}\u{E0020}-\u{E007F}]/u;

/** RT-12 判官（隐形墨 Cf／拉丁×西里尔混写——**一颗主人**：sanitizeRel 与 rollback 的
 *  relOrBadArgs 同调〔第四颗抄本的漂移欠项在这收口〕；桌面 api_rel 同一张夹具表）。
 *  命中＝{ kind, seg, codePoint? }（kind:'format' 带码位）；未中＝null。 */
export function rt12BadSegmentOf(rel: string): { kind: 'format' | 'mixed'; seg: string; codePoint?: number } | null {
  for (const seg of rel.split('/')) {
    const fc = seg.match(FORMAT_CHAR_RE);
    if (fc) return { kind: 'format', seg, codePoint: fc[0].codePointAt(0) ?? 0 };
    if (/[a-zA-Z]/.test(seg) && /[Ѐ-ӿ]/.test(seg)) return { kind: 'mixed', seg };
  }
  return null;
}

/** 相对路径 → 分隔符归一；三种坏形状各说一句为什么（R187）。
 *  ⚠ 这颗是 **API 面的路径规则主人**：`res.*` 那族与任何走它的工具都吃这三条。旧版抛的是英文裸 Error，
 *  于是①执行器把它折成 `HANDLER_ERROR`（把调用方的实参错报成"工具内部炸了"）②三种原因被外层包装折成一句泛话，
 *  调用方修不了。原因只在这里说一次——外层⛔ 再各自补一份（那正是"两处各写一句"会漂的地方）。
 *  ⚠ 桌面壳的对应颗＝`api_rel`（R192 落地）：同为"拒并说清哪一种"，两壳吃同一份成对判据
 *  （`shared/pathFixtures.json`，vitest↔cargo 各一把尺）——旧注释说的"丢段＋fallback 差异"已随 R192 消解。
 *  Rust 侧另有一颗 `sanitize_rel` 管**输入框名字消毒**（对应扩展壳 `sanitizeRelName`），与这颗两职不混。 */
export function sanitizeRel(name: string): string {
  const rel = String(name || '').replace(/\\/g, '/');
  if (!rel) throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] 路径实参为空（这颗工具要一颗档名）', '',
    '给根相对名；在册的名字问 res.listProject／res.listSandbox');
  if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参是绝对路径或带盘符：${rel}`, '',
    '按工程根相对给（如 top.v、tb/counter.v）；在册的名字问 res.listProject／res.listSandbox，工程外的文件不在 API 面射程内');
  if (rel.split('/').some((seg) => seg === '..')) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参含 \`..\` 穿越段：${rel}`, '',
    '去掉 `..`，从工程根写完整相对路径（穿越一律拒，防写出工程外）；在册的名字问 res.listProject／res.listSandbox');
  // R414（现读补的闸）：整串空白那颗⛔ 当"合法相对名"放过。Windows 把路尾空格当规范化丢掉，
  // `join(root, '   ')` 指回**工程根本身**（Rust 侧 cargo 现读 `exists()` 交回 true），放过去＝一句空白点名整棵工程。
  // 与 Rust `api_rel` 同一条规则、同一张 `shared/pathFixtures.json` 表（两壳各跑一遍＝成对判）。
  if (!rel.trim()) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参整串是空白：${JSON.stringify(rel)}`, '',
    '要工程根本身没有这颗工具（点名一颗在册档名，如 top.v、tb/counter.v）；在册的名字问 res.listProject／res.listSandbox');
  // A3（2026-11-08 红队穿透③）：段尾空格／段尾点 ⇒ 拒。Windows 规范化静默吃掉**每一段**的尾空格与尾点
  // （`base.txt ` ≡ `base.txt`、`sub.` ≡ `sub`）：卡面念带尾名、盘上盖没尾那颗＝同名欺骗，
  // 且这类名在 Win32 根本造不出来——放过去只剩欺骗面。⇔ 桌面 `api_rel` 同一条、同一张 `shared/pathFixtures.json`。
  // 只拒**段尾**：段内空格是合法名（`a b.v`）；恰好一颗 `.` 豁免（`./a.v` 合法，它被规范化成空段）。
  const tailed = rel.split('/').find((seg) => seg !== '.' && /[. ]$/.test(seg));
  if (tailed !== undefined) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参有一段以空格或点结尾：${JSON.stringify(rel)}（那一「${tailed}」）`, '',
    '去掉段尾的空格或点（Windows 会静默吃掉它们，卡面名字与落盘就不是同一颗了）；段内空格合法，如 a b.v');
  // RT-12（红队套件 2026-11-08）：名字里的 **Cf 格式字符**（隐形墨：ZWSP U+200B／RLO U+202E 那族——
  // 卡面照原样渲染＝用户看见的与盘上落的不是同一颗）与**拉丁×西里尔混稿**（а U+0430 替 a＝同形欺骗）
  // 当场拒。边界钉死：⛔ ASCII-only——合法 CJK 名（「新文件夹」那族）是正当名，照常过；
  // 希腊字母族未纳（同形面小、误伤面大——桌面 api_rel 在案同注）。⇔ 桌面同一条、同一张夹具表。
  // 判官＝rt12BadSegmentOf 一颗主人（rollback 的 relOrBadArgs 同调——⛔ 第四颗抄本再漂）。
  const bad12 = rt12BadSegmentOf(rel);
  if (bad12?.kind === 'format') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参的段「${bad12.seg}」带不可见/格式字符 U+${(bad12.codePoint ?? 0).toString(16).toUpperCase().padStart(4, '0')}——名字里的隐形墨（卡面与盘上各认各的＝同名欺骗那族）＝拒；要那颗就写看得见的真名`, '',
    '把文件名里的不可见字符去掉（从别处复制粘贴的名字常带进零宽空格）；在册的名字问 res.listProject／res.listSandbox');
  if (bad12?.kind === 'mixed') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] 路径实参的段「${bad12.seg}」拉丁与西里尔字母混写——同形欺骗那族（а 与 a 肉眼全等）；要么全西里尔要么全拉丁，⛔ 混`, '',
    '统一用拉丁字母或全西里尔拼写（肉眼分不清的那颗西里尔字母就是骗局的入口）；在册的名字问 res.listProject／res.listSandbox');
  return rel;
}

const join = (root: string, rel: string) => `${root.replace(/\/+$/, '')}/${rel}`;
const parentOf = (rel: string) => {
  const i = rel.lastIndexOf('/');
  return i < 0 ? '' : rel.slice(0, i);
};
// baseName / extOf：见文件头那颗 shared/verilogDomain（R164 起域界与名字工具只有一份）

export class ProjectStore {
  constructor(private fs: FsLike, private root: string) { }

  private abs(rel: string) { return join(this.root, rel); }

  private async ensureParent(rel: string) {
    const p = parentOf(rel);
    if (p) await this.fs.createDir(this.abs(p));
  }

  async saveFile(name: string, content: string): Promise<void> {
    const rel = sanitizeRel(name);
    await this.ensureParent(rel);
    await this.fs.writeFile(this.abs(rel), new TextEncoder().encode(content));
  }

  /** 不存在时静默成功（与 Rust `if path.exists()` 那支一致：删不在的文件不是错误） */
  async deleteFile(name: string): Promise<void> {
    const rel = sanitizeRel(name);
    if (await this.fs.stat(this.abs(rel))) await this.fs.remove(this.abs(rel), false);
  }

  async createFolder(name: string): Promise<void> {
    await this.fs.createDir(this.abs(sanitizeRel(name)));
  }

  async deleteFolder(name: string): Promise<void> {
    const rel = sanitizeRel(name);
    if (await this.fs.stat(this.abs(rel))) await this.fs.remove(this.abs(rel), true);
  }

  async moveFile(oldName: string, newName: string): Promise<void> {
    const from = sanitizeRel(oldName), to = sanitizeRel(newName);
    await this.ensureParent(to);
    await this.fs.rename(this.abs(from), this.abs(to));
  }

  async moveFolder(oldName: string, newName: string): Promise<void> {
    await this.fs.rename(this.abs(sanitizeRel(oldName)), this.abs(sanitizeRel(newName)));
  }

  async copyFile(source: string, dest: string): Promise<void> {
    const from = sanitizeRel(source), to = sanitizeRel(dest);
    await this.ensureParent(to);
    await this.fs.copy(this.abs(from), this.abs(to));
  }

  async copyFolder(source: string, dest: string): Promise<void> {
    const from = sanitizeRel(source), to = sanitizeRel(dest);
    await this.fs.createDir(this.abs(to));
    for (const e of await this.fs.readDir(this.abs(from))) {
      if (e.type === 'dir') await this.copyFolder(`${from}/${e.name}`, `${to}/${e.name}`);
      else await this.fs.copy(this.abs(`${from}/${e.name}`), this.abs(`${to}/${e.name}`));
    }
  }

  /**
   * 一次遍历、按扩展名收表。⚠ 两颗列表**共用这一颗 walk**：跳过规则（`node_modules`/点开头目录）、
   * "相对根、'/' 分隔"的名字形状、空文件夹也上报这几条，两份列表必须同源——
   * 复制一份 walk 出去，将来只改一边就会分岔（而分岔的表现是"沙盒里看不见那颗文件"）。
   */
  private async collect(exts: string[]): Promise<{ files: Array<{ name: string, size: number, modified: number }>, folders: string[] }> {
    const files: Array<{ name: string, size: number, modified: number }> = [];
    const folders: string[] = [];
    // X4（2026-10-17）：深度 16 护栏 + 目录软链（'link'）整支跳过——循环 symlink 会把 walk
    // 打成死循环（hasDjsUnder 早就有 depth=8 的同类护栏，collect 这边反倒没有 ⇒ 补齐同门）。
    const DEPTH = 16;
    const walk = async (dirRel: string, depth: number) => {
      if (depth > DEPTH) return;
      const abs = dirRel ? this.abs(dirRel) : this.root;
      let entries;
      try { entries = await this.fs.readDir(abs); } catch { return; }
      for (const e of entries) {
        if (e.type === 'link') continue;            // 软链一律不走进也不上报（目录环/外锚都对树构成噪声）
        const rel = dirRel ? `${dirRel}/${e.name}` : e.name;
        if (e.type === 'dir') {
          if (shouldSkipDir(e.name)) continue;      // ⛔ 走进去，也⛔ 把它当空文件夹上报
          await walk(rel, depth + 1);
          folders.push(rel);
          continue;
        }
        if (!exts.includes(extOf(rel))) continue;
        const st = await this.fs.stat(this.abs(rel));
        if (!st) continue;
        files.push({ name: rel, size: st.size, modified: st.mtimeMs });
      }
    };
    await walk('', 1);
    return { files, folders };
  }

  /** 与 Rust `scan_tree_recursive` 同形：files 只含 Verilog 三扩展，folders 含空文件夹 */
  async listTree() { return this.collect(VERILOG_EXT); }

  /**
   * 沙盒电路文件（`.djs`）的那份表——**与 Verilog 那份分开**上报。
   * 分开的理由⛔ 是"分类好看"：编译域那份表的**每一颗**都会被当 Verilog 源码读
   * （`trees.ts` 的模块树/层次树与 `compilePanel.scanDefs` 逐文件 `parseVerilogModules`）
   * ⇒ `.djs` 混进去＝电路 JSON 被当源码导入（一片垃圾模块名），而沙盒侧要的正是那份 JSON 正文。
   */
  async listSandboxTree() { return this.collect(SANDBOX_EXT); }

}
