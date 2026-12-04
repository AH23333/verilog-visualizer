import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R841：三颗界面漏译收口', () => {
  const en = (): string => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('快捷键页 caption、仿真速度滑块、API 配置收起钮都有英文项', () => {
    const s = en();
    expect(s).toContain("'快捷键': 'Keyboard Shortcuts',");
    expect(s).toContain("'仿真速度': 'Simulation speed',");
    expect(s).toContain("'收起 API 配置': 'Collapse API configuration',");
  });

  it('Peek 旧坐标键已随 R840 换用带 text 的模板删除，不留孤儿', () => {
    const s = en();
    expect(s).not.toContain("'{path} 第 {line} 行，第 {column} 列': '{path}, line {line}, column {column}',");
    expect(s).toContain("'{path} 第 {line} 行，第 {column} 列：{text}'");
  });
});
