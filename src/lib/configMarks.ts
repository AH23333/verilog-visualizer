/**
 * R415／W4 前半（桌面编辑器给那两颗配置档画红线）：把宿主 `checkConfigText` 交回的告警挂到行上。
 *
 * 为什么这一颗要存在：扩展壳那侧的红线由 `jsonValidation` 交给 VS Code（schema 住在
 * `extension/schemas/`），桌面壳的编辑器是自家 Monaco——没人画线，用户改 `.vv/api.json`
 * 改到不生效才知道（而"不生效"这件事只有角标／`sys.selfCheck` 说得出）。MAP #43 记的就是这一格。
 *
 * ⛔ 在这里判"哪里不对"：判据＝宿主那两颗运行期 fold（`gates::fold_api_overlay`／`fold_api_grants`，
 * ⇄ 本仓 `shared/apiOverlay.ts`／`shared/apiGrants.ts` 的同名孪生）。本档只做**落点**这一件事，
 * 句子原样带过去（改一句措辞＝两份说明书＝#124/#153 那一族）。
 * 也⛔ 拿静态 schema 当判据：那四颗 schema 从没被验证器真跑过（`contractSchemas.test.ts` 文件头
 * 自己写着本机⛔ ajv），而 R175 那颗事故正是"红线与运行期各说各话"。
 */

/**
 * 那两颗配置档的样子（**工程根那一份**，相对名以 `/` 分隔；其余档⛔ 来这排队）。
 * R415 自我纠正：首版写的是"末段等于那两名"（`sub/.vv/api.json` 也算），现读运行期那两颗主人
 * 否掉——`gates::effective`／`gates::grants_effective` 只 join `<工程根>/.vv/…`，子层里同名那颗它从不看。
 * 给它画红线＝把"这句不会生效"说给一颗本来就不参与折位的档（假告警），所以域界收在根上，
 * 与 protocol.rs::check_config_text_at 那两处 `==` 逐颗对齐（两壳同一副口径）。
 */
const CONFIG_DOC = /^\.vv\/api(\.grants)?\.json$/i;

/** 这颗档归⛔ 归这条腿管（非配置档＝编辑器⛔ 发那一枪，也⛔ 画任何线）。 */
export function isConfigDoc(rel: string): boolean {
  return CONFIG_DOC.test(rel.replace(/\\/g, '/'));
}

/**
 * 一句告警里"被点名的那颗名字"有三种包裹形状（现读两颗 fold 的模板：`「x」`／`["x"]`／裸的带点 id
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

/** 画到编辑器上的一条线（行号 1 起，Monaco 的列也 1 起）。 */
export interface ConfigMark {
  line: number;
  column: number;
  endColumn: number;
  message: string;
  /** 严重度只看宿主那颗 `ineffective`（＝这份正文一句都不生效），⛔ 匹配中文告警（#153 那一族）。 */
  error: boolean;
}

/** 一屏告警 → 一组线。`ineffective` 时全部升成 error（"改了没落地"这件事⛔ 用黄色糊过去）。 */
export function notesToMarks(text: string, notes: readonly string[], ineffective: boolean): ConfigMark[] {
  const lines = text.split('\n');
  return notes.map((note) => {
    const line = noteToLine(text, note);
    const width = (lines[line - 1] ?? '').length;
    return { line, column: 1, endColumn: Math.max(2, width + 1), message: note, error: ineffective };
  });
}
