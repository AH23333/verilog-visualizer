/**
 * UI 拉齐批 B73：文件编码域——状态栏读数与切换判据的唯一主人。
 *
 * 诚实面（⛔ 造假读数）：宿主编交回的是**解码后的文本**（BOM 幸存为正文首字符 \uFEFF），
 * 探测面只有 BOM——所以本域只收两档（UTF-8 / UTF-8 with BOM）；GBK/Big5/UTF-16 那些
 * 「从字节判编码」的活没有字节可读，**不做**（拿不到的档不放上栏，父会话第二件点名）。
 * 模型即真源：BOM 就是正文首字符——编码读数现读 model 首行首字符（⛔ 另养 per-panel 状态
 * 第二颗真源）；切换＝一次**真编辑**（插/删首字符——标脏/可撤销/保存链/外部对账链自然接手），
 * 「保存时生效」由此免费成立：不落盘不动磁盘，落盘写的就是编辑器里这份。
 */

/** UTF-8 BOM（正文首字符形态——转义写字面量，⛔ 零宽字符裸入源码〔看不见＝审不了〕）。 */
export const BOM_CHAR = '\uFEFF';

/** 编码档（两档封顶——探测面说破见头注）。 */
export type FileEncoding = 'utf-8' | 'utf-8-bom';

/** 状态栏念法（专名⛔ 过 i18n——两语同形，VS Code 同款原样）。 */
export function encodingLabel(enc: FileEncoding): string {
  return enc === 'utf-8-bom' ? 'UTF-8 with BOM' : 'UTF-8';
}

/** 首行文本 → 编码档（空串/无 BOM＝'utf-8'——⛔ 编第三档）。 */
export function detectEncodingOf(firstLine: string): FileEncoding {
  return firstLine.charCodeAt(0) === 0xfeff ? 'utf-8-bom' : 'utf-8';
}
