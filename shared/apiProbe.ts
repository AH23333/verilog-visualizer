/**
 * 闸①–④的**闸前预演**（D1 `sys.describeTool` 的判据主人，R200／#146）。
 *
 * 为什么现在才收成一份：这颗判据此前住 `extension/src/toolsDomain.ts::probeTool` 一处，而**桌面壳⛔ 这份出口**
 * ——主形态（独立桌面 + MCP 桥）上 agent 只能真打一枪才知道被哪道闸拦（＝#146 的本体）。
 * 桌面补一颗 `sys.describeTool` 时，如果 Rust 再手写一遍 blockers 的组装规则，两壳就会对同一个输入
 * 交出两种"为什么被拦"（本项目登记最多那一族）。所以：**判断与句子都住这一颗文件**，
 * 两壳各自只交"我这壳有没有实现体／必填表／档案授权结果"这几颗**输入**，
 * 由 `shared/apiProbeFixtures.json` 成对判（vitest `apiProbe.test.ts` ↔ cargo `gates::tests::probe_matches_shared_fixtures`）。
 *
 * ⚠ 射程（要说清，⛔ 假装比实际更宽）：
 *  · `missingArgs` 只查**必填那颗键在不在**；`badTypes`（#135）只查**在场实参对不对 schema 声明的 type**
 *    （含 `['string','null']` 数组形）——**范围／枚举两维两壳都不判**（判了＝预演说得比执行闸还宽）；
 *  · blockers 那几句是**给 agent 读的机读话**，与扩展壳逐字同串（同一颗判据交回两种话＝预演⛔ 能当证据）；
 *    用户屏幕上那句话由前端 `t()` 说（宿主拼整句人话＝#143 那一族，本文件⛔ 越界去做它）。
 */

export interface ProbeCaller {
  subject: string;
  surface: string;
  /** 扩展壳用它排除"用户在屏幕上自己点的 UI 面"也要弹卡那种自扰；桌面同语义。 */
  interactive?: boolean;
}

/** 本壳的在册事实：⛔ 契约的事——契约有账而本壳⛔ 实现体，正是 agent 最该先知道的那一颗。 */
export interface ProbeShell {
  registered: boolean;
  required: string[];
  /** 本壳那颗 schema 的 properties（#135 判类型用；键缺 type＝那颗⛔ 判）。 */
  properties?: Record<string, { type?: string | string[] }> | null;
}

/** 实参类型判据（#135 的主人；扩展壳执行闸 `toolRegistry.ts` 同吃这一颗，Rust 镜像＝`gates::arg_type_ok`）。
 * 射程如实：只判 JSON Schema 的 `type` 那一字（含数组形），⛔ 判范围／枚举／items／additionalProperties。
 * `null` 单判是 JS 的坑（typeof null==='object'）；未知类型名＝false（镜像 `typeof v === s` 永假的同形）。 */
export function argTypeOk(v: unknown, t: string | string[]): boolean {
  const one = (s: string): boolean =>
    s === 'null' ? v === null                            // JSON Schema 的 null 类型：typeof null==='object'，必须单判
      : s === 'array' ? Array.isArray(v)
      : s === 'object' ? typeof v === 'object' && v !== null && !Array.isArray(v)
        : typeof v === s;
  return Array.isArray(t) ? t.some(one) : one(t);   // dispatch 域有 type:['number','null'] 数组形声明
}

export interface ProbeInput {
  id: string;
  caller: ProbeCaller;
  shell: ProbeShell;
  /** 契约里那颗工具的定义（⛔ 契约查无＝`null`）。 */
  contractTool: { surfaces: string[]; requiresApproval?: boolean } | null;
  /** 闸③（档案）的结论由壳算（主人＝`shared/apiGrants.ts`），这里只吃结果。 */
  granted: boolean;
  args?: Record<string, unknown> | null;
}

export interface ProbeResult {
  id: string;
  surface: string;
  subject: string;
  surfaceOpen: boolean;
  surfaceGlobalOpen: boolean;
  surfaceInTool: boolean;
  granted: boolean;
  needsApproval: boolean;
  requiresApproval: boolean;
  missingArgs: string[];
  badTypes: string[];
  blockers: string[];
  verdict: 'ready' | 'blocked';
}

/** 总开关那一半（与 `apiOverlay.surfaceOpen` 同源的另一问：这条**线**关没关，⛔ 带工具身份）。 */
export function surfaceGlobalOpen(surfacesGlobal: Record<string, boolean> | undefined, surface: string): boolean {
  return (surfacesGlobal?.[surface] ?? true) !== false;
}

/**
 * 纯函数：⛔ 读盘、⛔ 碰 vscode/tauri、⛔ 执行任何工具。
 * `surfacesGlobal` 交进来是为了让 `surfaceGlobalOpen` 与 `surfaceInTool` 两半分开说（最坏情况 agent 要听的正是"哪一半关的"）。
 */
export function gateProbe(
  surfacesGlobal: Record<string, boolean> | undefined,
  input: ProbeInput,
): ProbeResult {
  const { id, caller, shell, contractTool, granted } = input;
  const surfaceOpen = surfaceGlobalOpen(surfacesGlobal, caller.surface) && (contractTool?.surfaces?.includes(caller.surface) ?? false);
  const missingArgs = (shell.required ?? []).filter((k) => input.args?.[k] === undefined);
  // #135：在场实参对 schema 声明的 type（⛔ 判范围/枚举；未声明 type 的键照旧容忍＝未知字段语义正当）。
  const badTypes = Object.entries(shell.properties ?? {})
    .filter(([k, p]) => input.args?.[k] !== undefined && p?.type !== undefined && !argTypeOk(input.args?.[k], p.type as string | string[]))
    .map(([k]) => k);
  const isOwnUi = caller.surface === 'ui' && caller.subject === 'ui' && caller.interactive === true;
  const blockers: string[] = [
    ...(!shell.registered ? [`未登记：registry ⛔ 这颗 id（闸①两半之一）`] : []),
    ...(!contractTool ? ['契约缺账：vv-api.defaults.json ⛔ 这颗 id（闸①两半的另一半）'] : []),
    ...(!surfaceOpen
      ? [`端点未开放：闸②按 surface=${caller.surface} 拒（${surfaceGlobalOpen(surfacesGlobal, caller.surface)
        ? `契约里这颗的 surfaces 没带 ${caller.surface}`
        : '契约总闸 surfacesGlobal 关着——这是放开这条线的产品开关，⛔ 改工程 api.json，它只许关'}）`]
      : []),
    ...(!granted ? [`档案未授权：闸③按 subject=${caller.subject} 拒（改 .vv/api.grants.json）`] : []),
    ...(missingArgs.length ? [`缺必填实参：${missingArgs.join(', ')}`] : []),
    ...(badTypes.length ? [`实参类型不合：${badTypes.join(', ')}`] : []),
  ];
  return {
    id, surface: caller.surface, subject: caller.subject,
    surfaceOpen,
    surfaceGlobalOpen: surfaceGlobalOpen(surfacesGlobal, caller.surface),
    surfaceInTool: !!contractTool?.surfaces?.includes(caller.surface),
    granted,
    needsApproval: !!contractTool?.requiresApproval && !isOwnUi,
    requiresApproval: !!contractTool?.requiresApproval,
    missingArgs, badTypes, blockers,
    verdict: blockers.length ? 'blocked' : 'ready',
  };
}
