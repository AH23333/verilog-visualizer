/**
 * R667bt（c94）：旧 AI 会话的「开发自述」在渲染层收口。
 *
 * c93 之前每轮 assistant 文本都以同一段引擎自述开头，后面跟模型读数与「现场随行」两行：
 *   opencode 引擎驱动：…（…）…。⚙ 本轮模型：vv-custom/…（换：…或设 VV_OPENCODE_MODEL）
 *   ⚙ 现场随行：工程树 44 颗
 *   <回答正文>
 * c93 已经改了写入端，但历史消息仍原样躺在 localStorage 里；用户重开旧会话就满屏重复。
 * 本函数只做显示层清洗：必须同时命中旧开场白与旧环境变量名，才剥掉这两行开发读数；
 * 新会话（没有 VV_OPENCODE_MODEL）与用户自己的话一律不碰。
 */
const LEGACY_INTRO_PREFIX = 'opencode 引擎驱动：';
const LEGACY_ENV_MARK = 'VV_OPENCODE_MODEL';

const LEGACY_INTRO = /^opencode 引擎驱动：工具回路与权限由 opencode 管理——项目内读写默认允许、项目外改动弹审批浮卡（仅这次\/本会话\/拒绝）；verilog 工具面经 MCP 桥常开挂载。会话长驻（sidecar 若重启＝上下文丢失，那会如实上屏）。/;
const LEGACY_MODEL_LINE = /^⚙ 本轮模型：[^\n]*?（换：[^）]*）[ \t]*\n?/;
const LEGACY_CONTEXT_LINE = /^⚙ 现场随行：工程树 \d+ 颗[ \t]*\n?/;

export function stripLegacyAssistantPreamble(text: string): string {
  if (!text.startsWith(LEGACY_INTRO_PREFIX) || !text.includes(LEGACY_ENV_MARK)) return text;
  let out = text.replace(LEGACY_INTRO, '');
  out = out.replace(LEGACY_MODEL_LINE, '');
  out = out.replace(LEGACY_CONTEXT_LINE, '');
  return out.replace(/^\n+/, '');
}

/** 会话搜索的取文口径：先做同一层旧自述清洗，再压空白——搜索命中的必须是用户屏幕上看得见的字。 */
export function searchableTextOfParts(parts: ReadonlyArray<{ type?: string; text?: unknown }>): string {
  return parts
    .map((part) => part.type === 'text' && typeof part.text === 'string' ? stripLegacyAssistantPreamble(part.text) : '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

