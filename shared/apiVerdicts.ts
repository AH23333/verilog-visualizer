// R210／#137 另半颗：拒单码 → 审计 verdict 的折叠主人。
// 故事（#137）：桌面 Rpc 支路曾把闸②③所有下落折成一支笔 `("denied", …)`——"工程关了这条端点"
// 被记成"有人摇了头"（R200 束1 就地补的那半颗，gates::verdict_for＋六调用点）。补完两壳仍各揣
// 一份真源、靠 cargo 读 TS 源文对账（单向、脆）；§8AC 登记的余项＝「共享 hint/verdict 主人与
// 成对夹具仍归 #137」。本档＝那份主人：code→verdict 一张全表（两壳错误码的并集逐颗
// 写死（R252 加 ALLOW_CLOSED；P5-7 补 TOO_MANY/UNSUPPORTED；RT-21 加 CREDENTIAL_FILE），⛔ 靠"恰好都落 error"的巧合）＋未知码回落 `error`。
// · Rust 镜像＝`src-tauri/src/gates.rs::verdict_for`；两壳同吃 `shared/apiVerdictsFixtures.json`
//   （vitest `tests/unit/apiVerdicts.test.ts` 与 cargo `verdicts_match_shared_fixtures` 各红一头）。
// · 消费点＝`extension/src/toolRegistry.ts::fail`（verdict 从此是码的纯函数，⛔ 再当调用点的
//   第二颗实参——#137 那颗坏就坏在"表对了一处、调用点折了另一处"）与桌面六调用点（照旧问 verdict_for）。
// · ⚠ verdict 词表的正本仍是 `extension/src/apiAudit.ts::AUDIT_VERDICTS`（七值名册）——
//   本档只管"哪颗码折成哪格 verdict"，⛔ 在这里重抄词表。
// · hint 的家照 #119／束2 已裁的分工：扩展每道闸自己的具体句（extensionHost 行为格钉）＋
//   桌面下限表 `gates::hint_for`；⛔ 压成一层。夹具里的 `hintRequired` 钉的是"每码必有非空
//   hint"这颗全称命题（桌面侧由 cargo 夹具臂断言）。

/** 两壳拒单码的并集：扩展 `ToolError['code']` ∪ 桌面 `errf` 码表（`IO_ERROR` 仅桌面，`VALUE_REJECTED` 两壳同用，`HOST_PANIC` 仅桌面＝dispatch 入口 catch_unwind 折出的那格；`TOO_MANY`/`UNSUPPORTED` 仅桌面＝P5-7 终端帽拒与平台诚实拒，2026-11-07 补登）。 */
export type ApiErrorCode =
  | 'NOT_REGISTERED' | 'SURFACE_DENIED' | 'NOT_GRANTED' | 'NOT_APPROVED'
  | 'BAD_ARGS' | 'BAD_REQUEST' | 'NOT_FOUND' | 'VALUE_REJECTED' | 'TOO_LARGE'
  | 'IO_ERROR' | 'HANDLER_ERROR' | 'ALLOW_CLOSED' | 'HOST_PANIC'
  | 'TOO_MANY' | 'UNSUPPORTED' | 'CREDENTIAL_FILE'
  | 'TOOL_TIMEOUT' | 'STALE_APPROVAL';

/** 拒单码 → 审计 verdict（#137 那张表的全量形）。 */
export const CODE_VERDICTS: Record<ApiErrorCode, string> = {
  NOT_REGISTERED: 'not-registered',
  SURFACE_DENIED: 'surface-denied',
  NOT_GRANTED: 'not-granted',
  NOT_APPROVED: 'denied',
  BAD_ARGS: 'error',
  BAD_REQUEST: 'error',
  NOT_FOUND: 'error',
  VALUE_REJECTED: 'error',
  TOO_LARGE: 'error',
  IO_ERROR: 'error',
  // R252／#177：T3 开关没开＝「没人能点头」的结构性拒绝——verdict 折进 denied 档（与 NOT_APPROVED 同人话类），
  // 但**码**自成一格：账上那句 [API_*] 机读码要分得开「人摇了头」与「闸本来就锁着」。
  ALLOW_CLOSED: 'denied',
  HANDLER_ERROR: 'error',
  // 桌面 dispatch 入口 catch_unwind 折出的那格（宿主 handler panic＝工具内部炸的更狠形：task 本来会静默死）
  // ——verdict 与 HANDLER_ERROR 同档 `error`，但**码**自成一格：账上分得开「handler 交了错」与「线程当场塌了」，
  // 现场细节在 `.vv/logs/panic-<本地日>.jsonl`（位置/payload/线程名），对账拿信封里的 trace。
  HOST_PANIC: 'error',
  // 桌面 term.rs 两码（P5-7 起就真打得出，2026-11-07 补登——apiDocCodes ② 扫全 .rs 抓到的在册欠账）：
  // TOO_MANY＝资源帽拒（会话 8 帽；与 TOO_LARGE 同族——帽是结构不是错，重试有意义）；
  // UNSUPPORTED＝平台诚实拒（非 Windows 无 ConPTY/剪贴板桥；⛔ 读成「这颗工具不存在」——NOT_REGISTERED 那格）。
  TOO_MANY: 'error',
  UNSUPPORTED: 'error',
  // RT-21（2026-11-08）：凭据档拒读＝政策性拒（与 ALLOW_CLOSED 同「闸锁着」档，⛔ 是「人摇了头」）——
  // 码自成一格：账上分得开「凭据档闸拒」与「HITL 拒」。名册正本＝shared/credentialFiles.json。
  CREDENTIAL_FILE: 'denied',
  // R502（2026-11-17）：sim.* 六颗的画布回执到帽（5000ms 两壳同数，tauriMirror ①-e11 钉）＝error——
  // 重试有意义，⛔ 读成永久挂；user.* 沙箱 5s 帽本就同码（ToolError 词表先在），这批它进了
  // [API_TOOL_TIMEOUT]／errf 字面族＝apiDocCodes ② 抓到，照「先落 error 再补表」进档。
  TOOL_TIMEOUT: 'error',
  // R17（15 号档·应答时重算半张，桌面）：审批卡等答窗里盘上旧文已变 ⇒ 人批的卡时刻 diff 对不上
  // 现盘 ⇒ 这票作废拒（重发弹新卡按现盘重算）。⛔ 折 denied——人没摇头（denied 专指 HITL 拒），
  // 折 error 且码自成一格：账上分得开「票过期」与「人摇头」；重试有意义（NOT_APPROVED 的 hint
  // 明说⛔ 重试，两者判据必须分开）。
  STALE_APPROVAL: 'error',
};

/** 折一颗码；未知码落 `error`（与两壳"兜底一律 error"同档——新码没进表＝先落 error 再补表，⛔ 瞎猜一格）。 */
export function verdictFor(code: string): string {
  return CODE_VERDICTS[code as ApiErrorCode] ?? 'error';
}
