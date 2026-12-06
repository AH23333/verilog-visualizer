import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  COMPILE_INPUT_TYPES,
  COMPILE_OUTPUT_TYPES,
  isCompileInputType,
  isCompileOutputType,
  panelInputValue,
} from '../../src/lib/ioRoles';

describe('R1035：编译画布 IO 角色——总线输入 NumEntry 不能再挂到只读输出', () => {
  it('NumEntry 是输入、不是输出（与沙盒 SB_IN_TYPES 同侧）', () => {
    expect(isCompileInputType('NumEntry')).toBe(true);
    expect(isCompileOutputType('NumEntry')).toBe(false);
    expect(isCompileInputType('Button')).toBe(true);
    expect(isCompileInputType('Clock')).toBe(true);
    expect(isCompileInputType('Input')).toBe(true);
    expect(isCompileOutputType('NumDisplay')).toBe(true);
    expect(isCompileOutputType('Lamp')).toBe(true);
  });

  it('输入/输出角色表不重叠，避免同一个器件两边都出现', () => {
    const overlap = COMPILE_INPUT_TYPES.filter((t) => (COMPILE_OUTPUT_TYPES as readonly string[]).includes(t));
    expect(overlap).toEqual([]);
  });

  it('多位输入保留完整向量，单字符按位宽补齐', () => {
    expect(panelInputValue('1010', 4)).toBe('1010');
    expect(panelInputValue('1', 4)).toBe('1111');
    expect(panelInputValue('x', 4)).toBe('xxxx');
    expect(panelInputValue('0', 1)).toBe('0');
    expect(panelInputValue('x', 1)).toBe('0');
  });

  it('Canvas 已接线到共享角色表，不再保留本地 OUT_TYPES 副本', () => {
    const canvas = readFileSync(resolve(process.cwd(), 'src/components/Canvas.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(canvas).toContain("from '../lib/ioRoles'");
    expect(canvas).toContain('isCompileInputType(t)');
    expect(canvas).toContain('!isCompileOutputType(t)');
    expect(canvas).not.toContain("const OUT_TYPES = ['Lamp', 'Display7', 'NumDisplay', 'NumEntry'");
  });
});
