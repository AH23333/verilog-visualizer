/**
 * R1035：编译画布的 IO 面板角色表。
 *
 * 真窗实锤：顶层 4 位输入 `input wire [3:0] sw` 编译后落成 digitaljs 的 `NumEntry`，
 * 但 `Canvas.listInputs` 只认 `Button/Clock`，`listOutputs` 却把 `NumEntry` 收进
 * OUT_TYPES ⇒ 输入面板 INPUTS=2、OUTPUTS=3，`sw` 挂在只读输出里（值 `xxxx`），
 * 用户没法驱动总线输入。沙盒侧的 `SB_IN_TYPES` 早就含 `NumEntry`、OUT 不含它——
 * 这里把编译侧对齐到同一份角色语义，避免两套面板对同一个器件给出相反身份。
 */

export const COMPILE_INPUT_TYPES = ['Button', 'Clock', 'NumEntry', 'Input'] as const;
export const COMPILE_OUTPUT_TYPES = ['Lamp', 'Display7', 'NumDisplay', 'Output', 'Led', 'SevenSegment'] as const;

export const isCompileInputType = (type: string): boolean =>
  (COMPILE_INPUT_TYPES as readonly string[]).includes(type);

export const isCompileOutputType = (type: string): boolean =>
  (COMPILE_OUTPUT_TYPES as readonly string[]).includes(type);

/** 面板读数归一：1 位只认高电平，多位保留向量；缺失/单字符按位宽补齐，避免只画一格。 */
export function panelInputValue(raw: string, bits: number): string {
  const s = String(raw ?? 'x').replace(/^Vector3vl\s+/, '');
  const n = Math.max(1, Math.trunc(Number(bits) || 1));
  if (n === 1) return s === '1' ? '1' : '0';
  if (/^[01xz]$/i.test(s)) return s.repeat(n);
  return s.length === n ? s : s.padStart(n, '0').slice(-n);
}
