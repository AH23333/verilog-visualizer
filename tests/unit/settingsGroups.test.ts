/**
 * R456／报障⑨：设置页分类分组的真跑判据（纯算子，⛔ 源码正则）。
 * 用户报「设置页未学习 vscode 样式」里能静态验的那一半＝信息架构（分类分组）。
 */
import { describe, it, expect } from 'vitest';
import { settingsGroupOf, groupSettingRows, SETTINGS_GROUPS } from '../../src/canvas/settingsGroups';

type Row = { row: { spec: { key: string } } };
const mk = (...keys: string[]): Row[] => keys.map((key) => ({ row: { spec: { key } } }));

describe('设置项分组', () => {
  it('key 前缀 → 分组（含 verilogViz. 前缀与顶层平名）', () => {
    expect(settingsGroupOf('compile.topModule')).toBe('compile');
    expect(settingsGroupOf('verilogViz.sandbox.gridSize')).toBe('sandbox');
    expect(settingsGroupOf('bindings.policy')).toBe('bindings');
    expect(settingsGroupOf('agent.backend')).toBe('agent');
    expect(settingsGroupOf('mcp.allowOutsideProject')).toBe('mcp');
    expect(settingsGroupOf('window.openFoldersInNewWindow')).toBe('window');
    expect(settingsGroupOf('editor.fontSize')).toBe('editor');
    expect(settingsGroupOf('files.autoSave')).toBe('editor');
    expect(settingsGroupOf('language')).toBe('other');
  });

  it('分组表覆盖 8 族且 id 唯一（渲染层的 GROUP_LABEL 按它配）', () => {
    expect(SETTINGS_GROUPS.length).toBe(8);
    expect(new Set(SETTINGS_GROUPS.map((g) => g.id)).size).toBe(8);
  });

  it('同族相邻、组内保持入参原序、只在组首打标记', () => {
    const out = groupSettingRows(mk('agent.backend', 'compile.noOpt', 'agent.allowShell', 'sandbox.gridSize', 'compile.topModule'));
    expect(out.map((r) => r.row.spec.key)).toEqual([
      'compile.noOpt', 'compile.topModule', 'sandbox.gridSize', 'agent.backend', 'agent.allowShell',
    ]);
    expect(out.map((r) => r.groupStart)).toEqual([true, false, true, true, false]);
    expect(out.map((r) => r.group)).toEqual(['compile', 'compile', 'sandbox', 'agent', 'agent']);
  });

  it('空表不炸；单组只打一颗组首（⛔ 每行一个标题）', () => {
    expect(groupSettingRows([])).toEqual([]);
    expect(groupSettingRows(mk('compile.a', 'compile.b', 'compile.c')).map((r) => r.groupStart))
      .toEqual([true, false, false]);
  });
});
