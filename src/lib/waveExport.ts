// R634：波形面板的导出口——「多位总线口的导出形」收口（体检定罪的两处洞都压在这颗纯函数里）：
//  ① 值形＝**引擎原始位串**（'0101' 带前导零、'10x1' 带 x/z）——⛔ 过 Number：CSV 里 0101 一旦
//     被当数字，Excel 打开成 101，多位总线口的位对齐全丢（前导零＝位宽信息本身）。
//  ② 标注列＝纯 0/1 值才配 hex/dec（人读友好），含 x/z 的行 hex 留空——⛔ 抄面板 hexVal 的
//     'x' 折法（那只为屏上短标签设计：10x1→'x' 丢信息，导出面不许丢）。
// 数据源＝WaveformPanel 的迁移历史（每通道 [{t,v}]），每行一次跳变（VCD 的 value-change 语义，
// 电平段由相邻行推出）——定长窗 600 tick 内的全部历史都出，⛔ 只出可见像素。
export interface WaveExportChannel { name: string; bits: number }
export interface WaveExportTransition { t: number; v: string }

/** 纯 0/1 位串才出 hex/dec；空串与含 x/z 一律出空（⛔ 造一个说谎的 'x' 值）。 */
function radixLabel(bin: string): { hex: string; dec: string } {
  if (!bin || /[^01]/.test(bin)) return { hex: '', dec: '' };
  try {
    const bi = BigInt('0b' + bin);              // BigInt：⛔ Number——>53 位总线 parseInt 会静默失真
    return { hex: bi.toString(16), dec: bi.toString(10) };
  } catch { return { hex: '', dec: '' }; }
}

/** CSV 字段：空串与含逗号/引号/换行的都按 RFC4180 显式引号化（空值＝`""`，⛔ 和"列缺失"同形）。 */
function csvField(s: string): string {
  return (s === '' || /[",\r\n]/.test(s)) ? JSON.stringify(s) : s;
}

export function waveTransitionsToCsv(
  channels: WaveExportChannel[],
  history: Map<string, WaveExportTransition[]>,
): string {
  const lines = ['tick,net,bits,value_bin,value_hex,value_dec'];
  for (const ch of channels) {
    for (const tr of history.get(ch.name) ?? []) {
      const { hex, dec } = radixLabel(tr.v);
      lines.push(`${tr.t},${csvField(ch.name)},${ch.bits},${csvField(tr.v)}${hex ? ',' + hex + ',' + dec : ',,'}`);
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/** 浏览器 blob 下载（与 browserHost 那腿同款形状；波形＝临时调试产物，走直下⛔ 宿主另存对话框）。 */
export function downloadWaveText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadWavePng(filename: string, canvas: HTMLCanvasElement): void {
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}
