/**
 * R919：DFF/存储端口对话框标题把实例名硬切到 24 字，第 25 字起永远看不到，且无 title。
 * 真窗 modal-harness `which=dff|memports&err=1`（37 字中文名）：两框标题都停在 24 字，
 * 320/280 档标题单行占 240/200 宽、没有省略号提示。
 * 修：两框改用完整 cellName，标题单行省略并挂 title；布局仍可收缩。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const dff = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const mem = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

const headStyle = "flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'";

describe('R919：端口配置框标题硬切实例名', () => {
  it('DFF 框用完整实例名并挂 title', () => {
    expect(dff).toContain('const cellName = String(cell.get(\'label\') || cell.get(\'net\') || cell.id);');
    expect(dff).toContain('<span title={cellName} style={{ ' + headStyle + ' }}>{t(\'寄存器端口配置 — {name}\', { name: cellName })}</span>');
    expect(dff).not.toContain('.slice(0, 24)');
  });

  it('存储端口框同款', () => {
    expect(mem).toContain('const cellName = String(cell.get(\'label\') || cell.get(\'net\') || cell.id);');
    expect(mem).toContain('<span title={cellName} style={{ ' + headStyle + ' }}>{t(\'存储器端口配置 — {name}\', { name: cellName })}</span>');
    expect(mem).not.toContain('.slice(0, 24)');
  });
});
