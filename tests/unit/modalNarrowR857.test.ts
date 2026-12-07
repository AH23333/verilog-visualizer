/**
 * R857：画布四个固定宽对话框（DFF 620 / FSM 560 / MemPorts 680 / MemoryView 420）
 * 在 400 CSS px 下没有视口上限，右侧整块出屏。
 * 现在统一 maxWidth: calc(100vw - 16px) + minWidth: 0；
 * 端口行再允许换行，400/280 档内部控件也不再横向越界。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R857：画布对话框窄档视口上限', () => {
  it.each([
    ['src/components/DffPortsModal.tsx', 620],
    ['src/components/FsmTableModal.tsx', 560],
    ['src/components/MemPortsModal.tsx', 680],
  ])('%s：宽度 %i 但带视口上限与可收缩', (file, width) => {
    const src = read(file);
    expect(src).toContain(`width: ${width}, maxWidth: 'calc(100vw - 16px)', minWidth: 0`);
  });

  it('MemoryView：8 位 420 / 多位 560，同样带视口上限与可收缩', () => {
    expect(read('src/components/MemoryViewModal.tsx')).toContain(
      "width: bits > 16 ? 560 : 420, maxWidth: 'calc(100vw - 16px)', minWidth: 0",
    );
  });

  it('DFF / MemPorts：端口行允许换行，窄档控件不再撑破面板', () => {
    expect(read('src/components/DffPortsModal.tsx')).toContain("flexWrap: 'wrap' as const");
    expect(read('src/components/MemPortsModal.tsx')).toContain("flexWrap: 'wrap' as const");
  });
});
