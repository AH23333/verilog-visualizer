/**
 * 授权闸③ `.vv/api.grants.json` 的**折叠主人**＋**调用方身份词表**（R200 束2／#116 最后一半＋#130）。
 *
 * 为什么要有这颗文件（两条独立现读）：
 *  ① 折叠与判定语义此前只住 `extension/src/apiGrants.ts`，而 `src-tauri/src/` 对 `grants` **零命中**——
 *    同一份工程在 VS Code 里给某位调用方划了白名单、在独立桌面上⛔ 有人念＝**两壳安全档不同**
 *    （与 `.vv/api.json` 那颗是同一族，法同 `shared/apiOverlay.ts`：两壳各自去拿原始文本，拿到一律交这颗主人折）。
 *  ② **词表与运行期身份此前零交集**（#130）：旧词表是三处手写的 `ui / mcp:<serverId> / cli:<proc>`，
 *    而运行期真交回的身份是 `ui`（扩展壳人面）・`agent`（两壳的桥，`mcpBridge.ts` 那颗 `CALLER_AGENT` 传输固化）・
 *    `desktop`（桌面人面）。合起来的后果两种写法都不是用户以为的那个：照文档与 schema 写 `mcp:agent`
 *    ⇒ schema 绿、无告警、而闸③⛔ 会去查那条（生产 caller 交回 `agent`）＝**静默 fail-open**；
 *    照真相写 `agent` ⇒ 编辑器红波浪线＋运行期告警"永远不会被任何调用方取到"——**那句在那一刻是假的**。
 *    ⇒ 词表的正本从此住这颗文件，schema 的 `propertyNames`、告警文案、两壳的字面量一律与它对账
 *    （`mcp:*`/`cli:*` 那两种形状因⛔ 生产者而被摘掉：等真接多颗 server 时先在这颗表里加名字，
 *    ⛔ 先在别处发明形状＝本仓自己立过的"提前发明无消费方字段"禁项）。
 *
 * 语义（⛔ 改任何一条都要同批改 `schemas/vv-grants.schema.json` 与那把防漂尺）：
 *  · **只收窄永不放宽**：闸①登记→闸②端点→**本闸**→闸④审批的硬序在前，本闸⛔ 能豁免固有 `requiresApproval`/`perm`。
 *  · 文件缺席／某调用方⛔ 绑 profile ⇒ 它不受本闸约束；**绑了个查无此名的 profile ⇒ 该调用方白名单清空**（fail-closed：
 *    作者明确想绑定而档案缺失，是"错发错"⛔ 是"忘写"）。
 *  · 文件解析／形状坏 ⇒ 告警并当作缺席（授权档是收窄器，收窄器自身坏了⛔ 砖死全 UI；姿态同 `apiOverlay.ts`「紧告警宽运行」）。
 *    ⚠ 这里⛔ 许写"请重启窗口"（R240／#116 余下半）：两壳都**每一枪现读**这份档（桌面 `gates::grants_effective`
 *    从落地起就是逐枪读盘，扩展壳自 R240 起由 `executeTool` 头部 `freshGrants` 跟上），改好文件＝下一枪即生效。
 *    叫用户重启既⛔ 必要，也正好是本仓立在卷首的那条禁项——"请重启"算缺陷。
 *  · 白名单里⛔ 契约在册的名字＝那条永不命中 ⇒ 逐颗点名进 `notes`（R181），⛔ 静默收下、也⛔ 因此整颗闸失效。
 */

/** 运行期真交回的调用方身份（#130 的唯一正本）。 */
export const SUBJECT_UI = 'ui';
export const SUBJECT_AGENT = 'agent';
export const SUBJECT_DESKTOP = 'desktop';
export const SUBJECTS: readonly string[] = [SUBJECT_UI, SUBJECT_AGENT, SUBJECT_DESKTOP];

/** subject 形状的判定（⛔ 在此再抄一份名单：名单＝`SUBJECTS`）。 */
export function isKnownSubject(subject: string): boolean {
  return SUBJECTS.indexOf(subject) >= 0;
}

/** 词表那句人话（进告警文案，与 `SUBJECTS` 同源）。 */
export const SUBJECT_VOCAB_HINT = SUBJECTS.join(' / ');

/**
 * 两份坏档（解析失败／形状不对）共用的后半句——R240 起它是**一颗常量**而⛔ 两处手抄：
 * 同一道闸的两种坏法要下落相同（前者只说"当作未设置"、后者连下落都没说＝读者⛔ 知道这道闸现在设不设防），
 * 而"何时生效"那句是**产品承诺**（逐枪现读），桌面 `gates::GRANTS_FAIL_OPEN_TAIL` 与它逐字同串，
 * 由 `gates.rs::grants_fail_open_sentence_is_the_ts_owner_verbatim` 钉 byte 相等。
 */
export const GRANTS_FAIL_OPEN_TAIL = '这道自设的闸当作未设置（白名单不会生效，其余安全闸照旧）——每次调用现读这份档，改好即生效';

export interface VVGrantsFold {
  /** `.vv/api.grants.json` 在盘上读到了（读到但解析失败也算在场）。 */
  present: boolean;
  /** 三态的第三态（R434／#204）：在场而读不动＝事实串，其余两态＝`undefined`。
   *  与 `Fold::readError` 同一颗纪律：⛔ 把"读不动"折成"没那份档案"＝用户写下的白名单静默失效而面板说没档。
   *  桌面镜像＝`gates::Grants::read_error`。 */
  readError?: string;
  /** 闸③真在跑＝解析成功且形状对。 */
  active: boolean;
  /** 已绑档案的 subject → 工具 id 白名单（未绑的调用方⛔ 在此表＝不受此闸约束）。 */
  bound: Record<string, string[]>;
  /** 逐颗点名的告警（fail-closed、野 id、错拼 subject 都在这）。 */
  notes: string[];
}

function absent(present: boolean): VVGrantsFold {
  return { present, active: false, bound: {}, notes: [] };
}

/**
 * 折一份授权档。`contractToolIds`＝**生效契约**的工具 id 全集（白名单里的名字要对着它查，R181：
 * 那颗⛔ 认得工具账的档会让一次打字错误把整道闸废掉）；`rawText`＝null 表示文件缺席。
 */
export function foldApiGrants(contractToolIds: readonly string[], rawText: string | null): VVGrantsFold {
  if (rawText === null) return absent(false);
  const present = absent(true);
  let parsed: { subjects?: unknown; profiles?: unknown };
  try {
    parsed = JSON.parse(rawText.replace(/^\uFEFF/, '')) as typeof parsed;
  } catch {
    return { ...present, notes: [`api.grants.json 解析失败：${GRANTS_FAIL_OPEN_TAIL}`] };
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.subjects !== 'object' || parsed.subjects === null
    || typeof parsed.profiles !== 'object' || parsed.profiles === null) {
    return { ...present, notes: [`api.grants.json 形状不对（需要 subjects/profiles 两张表）：${GRANTS_FAIL_OPEN_TAIL}`] };
  }
  const notes: string[] = [];
  const bound: Record<string, string[]> = {};
  // 数组不是档案表，但不能因此解除已经声明的绑定。
  const profiles = Array.isArray(parsed.profiles) ? {} : parsed.profiles as Record<string, unknown>;
  // 同一颗 profile 可以绑在几颗 subject 上；白名单里的野名是**那份 profile 自己的病**，
  // 逐颗 subject 各报一遍＝同一句刷屏（而且人会以为是两条不同的档案坏了）。每颗 profile 只点一次。
  const ghostReported = new Set<string>();
  for (const [subject, profile] of Object.entries(parsed.subjects as Record<string, unknown>)) {
    if (!isKnownSubject(subject)) {
      notes.push(`subjects 里的「${subject}」不在调用方身份词表（＝${SUBJECT_VOCAB_HINT}）里＝不像任何端点身份：这条档案谁都不会取到，那道自设的闸其实不会生效`);
    }
    if (typeof profile !== 'string' || !profile) {
      notes.push(`subjects["${subject}"] 绑定值不是 profile 名：该档案条目忽略`);
      continue;
    }
    const list = profiles[profile];
    if (list === undefined) {
      bound[subject] = [];
      notes.push(`subjects["${subject}"] → 「${profile}」在 profiles 里查无此档案：白名单清空（fail-closed）`);
      continue;
    }
    if (!Array.isArray(list) || list.some((x) => typeof x !== 'string')) {
      bound[subject] = [];
      notes.push(`profiles["${profile}"] 不是工具 id 数组：该调用方白名单清空（fail-closed）`);
      continue;
    }
    if (!ghostReported.has(profile)) {
      const ghosts = (list as string[]).filter((x) => contractToolIds.indexOf(x) < 0).map(String);
      if (ghosts.length) {
        notes.push(`profiles["${profile}"] 里 ${ghosts.length} 颗在契约无此登记（${ghosts.slice(0, 6).join(', ')}${ghosts.length > 6 ? ' …' : ''}）＝那几条永不命中；真名清单＝sys.listTools`);
      }
      ghostReported.add(profile);
    }
    bound[subject] = (list as string[]).filter(Boolean);
  }
  return { present: true, active: true, bound, notes };
}

/**
 * 三态的**第三态**怎么折（R434／#204）：档案在盘上而读不动＝`present` 仍为真（它确实在那里），
 * 而闸⛔ 在跑（`active:false`＝这一枪按"没有档案闸"走）。与 `overlayUnreadable` 同一颗形状，
 * 桌面镜像＝`gates::grants_effective` 的 `Err(e)` 分支；读者只分类，折法⛔ 有第二处。
 */
export function grantsUnreadable(contractToolIds: readonly string[], fact: string): VVGrantsFold {
  return { ...foldApiGrants(contractToolIds, null), present: true, readError: fact };
}

/** 闸③唯一判定入口：本闸⛔ 在跑＝true；subject 未绑档案＝true（不受此闸）；绑了＝白名单内才放行。 */
export function grantAllows(fold: Pick<VVGrantsFold, 'active' | 'bound'>, subject: string, toolId: string): boolean {
  if (!fold.active) return true;
  const list = fold.bound[subject];
  if (!list) return true;
  return list.indexOf(toolId) >= 0;
}

/** 一份折叠结果在界面上说得出的一段读数（⛔ 造整句中文——句子是界面层 `t()` 的活）。
 *  `readError` 交 `null` 而⛔ 交 `undefined`：键名与桌面 `gates::grants_summary` 逐字同套，而 JSON 里
 *  `undefined` 会**整颗键消失**（两壳键集差一颗＝`rpcReplyFaces` 那把成对尺当场红）。 */
export function grantsSummary(fold: VVGrantsFold): {
  present: boolean; active: boolean; boundSubjects: string[]; notes: string[]; readError: string | null;
} {
  return {
    present: fold.present, active: fold.active,
    boundSubjects: Object.keys(fold.bound).sort(), notes: fold.notes.slice(),
    readError: fold.readError ?? null,
  };
}
