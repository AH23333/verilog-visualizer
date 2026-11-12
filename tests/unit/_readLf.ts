// R443／#210：读源档那颗共用读者——「读时统一行尾」。
// 病（R434 全量那跑咬到的）：抽取正则只假设 LF（"```jsonc\n"、";\n"、前瞻 "\n    DesktopTool {"），
// 而盘上那颗档随时可能被编辑器写成 CRLF——contractSchemas ⑤ 那次当场交回 0 颗键（尺聋）。
// 根治（#210 的裁决口径）：⛔ 在每颗正则里各撒一遍 `\r?\n`（各改各的＝第二份规则会长回漂移），
// 行尾责任全收进这颗主人——读进来的串一律 `\r\n` 归一成 `\n`，下游正则只写 `\n`。
// ⚠ 路径拼接归各档自己的 ROOT（这颗只管「读＋归一」，⛔ 代管各档的工程根推寻）。
// 正件：contractSchemas ⑤ 「源档被写成 CRLF 也照抽」——把真档模拟成 CRLF 落临时档，
//   readLf 读回必须无 `\r` 且同一颗 `\n` 正则抽出同一批键（主人坏了它先红）。
import { readFileSync } from 'node:fs';

/** 串版主人：CRLF 归一成 LF（正件钉的就是它；变异自证＝摘它→正件红）。 */
export function toLf(s: string): string {
  return s.replace(/\r\n/g, '\n');
}

/** 读档主人：读进来就统一行尾。 */
export function readLf(p: string): string {
  return toLf(readFileSync(p, 'utf8'));
}
