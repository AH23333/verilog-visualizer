import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (file: string): string => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('R777：D 触发器/存储器端口弹窗页脚补 24px', () => {
  it.each([
    ['src/components/DffPortsModal.tsx', 'data-dffports-cancel', 'data-dffports-apply'],
    ['src/components/MemPortsModal.tsx', 'data-memports-cancel', 'data-memports-apply'],
  ])('%s 取消与应用钮都带 minHeight: 24', (file, cancel, apply) => {
    const s = read(file);
    expect(s).toMatch(new RegExp(`${cancel}[\\s\\S]*?minHeight: 24, padding: '0 12px'`));
    expect(s).toMatch(new RegExp(`${apply}[\\s\\S]*?minHeight: 24, padding: '0 14px'`));
  });
});
