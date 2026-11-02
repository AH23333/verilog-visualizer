/**
 * R415／W4 前半→R416 扩全（桌面编辑器给四颗配置档画红线）：把宿主 `checkConfigText`
 * 交回的告警挂到行上。
 *
 * 为什么这一颗要存在：扩展壳那侧的红线由 `jsonValidation` 交给 VS Code（schema 住在
 * `extension/schemas/`），桌面壳的编辑器是自家 Monaco——没人画线，用户改 `.vv/api.json`
 * 改到不生效才知道（而"不生效"这件事只有角标／`sys.selfCheck` 说得出）。MAP #43 记的就是这一格。
 *
 * ⛔ 在这里判"哪里不对"：判据＝宿主那侧运行期主人（api/grants＝两颗 fold `gates::fold_api_overlay`／
 * `fold_api_grants`，⇄ 本仓 `shared/apiOverlay.ts`／`shared/apiGrants.ts` 的同名孪生；层表＝
 * `bindings_chain`／`doc_role_of` 那几颗读侧主人）。本档只做**落点**这一件事，句子原样带过去
 * （改一句措辞＝两份说明书＝#124/#153 那一族）。
 * 也⛔ 拿静态 schema 当判据：那几颗 schema 从没被验证器真跑过（`contractSchemas.test.ts` 文件头
 * 自己写着本机⛔ ajv），而 R175 那颗事故正是"红线与运行期各说各话"。
 */

/**
 * 只读脸那三名（**工程根**那一份，相对名以 `/` 分隔）：跳目录闸把写侧整棵 `.vv/` 挡着
 * （审计账与授权档住在同一棵树——R390 补闸的原文），所以编辑器把它们呈成只读＋档头一句 why。
 * 域界＝`==` 根上那一份（⛔ 末段匹配）：`gates::effective`／`gates::grants_effective`（与 #148
 * 的声明档）都只 join `<工程根>/.vv/…`，给子层同名那颗画红线＝假告警（R415 自我纠正那一刀）。
 */
const READONLY_DOC = /^\.vv\/(?:api(?:\.grants)?|project)\.json$/i;

/**
 * 层表的名字（＝protocol.rs::META_FILE／扩展壳 sandboxFiles.META_FILE，漂移闸⑬钉两边逐字相等）。
 * **任意一层都有一张**（`meta_path` 拼的就是 `<目录>/.verilogviz.json`），所以这颗按**末段名**认
 * ——与 `.vv` 族只认根上那一份是两副域界，但都是运行期读出来的形状（`bindings_chain`／
 * `doc_role_of` 从文档所在目录逐层各读各的那张），⛔ 把两副摆成一副。
 */
const META_FILE = '.verilogviz.json';

/** 这颗档呈**只读脸**（写侧那颗跳目录闸为的是同一棵树里的审计账与授权档）。 */
export function isReadonlyConfigDoc(rel: string): boolean {
  return READONLY_DOC.test(rel.replace(/\\/g, '/'));
}

/**
 * 这颗档归**这条红线腿**管（编辑器发不发 `checkConfigText` 那一枪）：只读三名＋任意目录的层表
 * （层表可编辑＝真正"保存前校验"的那颗——它不在 `.vv/` 那棵被挡的树里）。
 * 非配置档＝编辑器⛔ 发那一枪，也⛔ 画任何线。
 */
export function isCheckableConfigDoc(rel: string): boolean {
  const p = rel.replace(/\\/g, '/');
  return isReadonlyConfigDoc(p) || p.toLowerCase().split('/').pop() === META_FILE;
}

/**
 * 一句告警里"被点名的那颗名字"有三种包裹形状（现读几颗主人的模板：`「x」`／`["x"]`／裸的带点 id
 * 如 `fs.rename`、`api.json`）。⛔ 认句子结构（"未知工具"打头之类＝第二份说明书，改一句措辞就瞎，
 * #153 那一族），只认这三对包裹符与那副 id 形状。
 */
function candidateNames(note: string): string[] {
  const out: string[] = [];
  const re = /「([^」]+)」|\["([^"]+)"\]|\b([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)\b/gi;
  for (const m of note.matchAll(re)) {
    const t = m[1] ?? m[2] ?? m[3];
    if (t) out.push(t);
  }
  return out;
}

/**
 * 一条告警挂到哪一行：拿句里**最具体的那颗名字**（最长的候选）去正文里找第一处提到它的行；
 * 都不在场（或这句压根没点名）＝挂第 1 行——整份拒／解析失败／版本比内置新本来就是"这份档"这一件事，
 * ⛔ 编一个像模像样的行号（假精确比"挂在头上"更误导人）。
 * 为什么取最长而不是取第一个：`profiles["p1"] 里 1 颗在契约无此登记（no.such.tool）…` 那句里
 * `p1` 在 2、3 两行都有，而那句真正在指的是 `no.such.tool` 那一颗——短名字先进句子≠先是该修的地方。
 */
export function noteToLine(text: string, note: string): number {
  const lines = text.split('\n');
  const cands = candidateNames(note).sort((a, b) => b.length - a.length);
  for (const name of cands) {
    const i = lines.findIndex((l) => l.includes(name));
    if (i >= 0) return i + 1;
  }
  return 1;
}

/** 宿主回包里的一条告警（R416 起**每句带自己的严重度**——`{notes[], ineffective}` 演进来的形状：
 * 层表可以同帧有一段坏形（红）与几个角色词打错（黄），顶层一颗布尔盖不住两句不同颜色的话）。 */
export interface ConfigNote {
  message: string;
  /** 严重度＝宿主判出来的（api/grants＝整份⛔ 生效；层表＝段坏红／词错黄），⛔ 在 SPA 侧再猜。 */
  error: boolean;
}

/** 画到编辑器上的一条线（行号 1 起，Monaco 的列也 1 起）。 */
export interface ConfigMark {
  line: number;
  column: number;
  endColumn: number;
  message: string;
  /** 严重度＝宿主回执那句自带的（R416 起 per-note），⛔ 匹配中文告警（#153 那一族）。 */
  error: boolean;
}

/** 一屏告警 → 一组线：一句一颗 mark，各带各的严重度（R415 的 `ineffective` 位折进每句）。 */
export function notesToMarks(text: string, notes: readonly ConfigNote[]): ConfigMark[] {
  const lines = text.split('\n');
  return notes.map((n) => {
    const line = noteToLine(text, n.message);
    const width = (lines[line - 1] ?? '').length;
    return { line, column: 1, endColumn: Math.max(2, width + 1), message: n.message, error: n.error };
  });
}
