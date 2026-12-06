/**
 * R456／报障⑨：设置页分类分组的真跑判据（纯算子，⛔ 源码正则）。
 * 用户报「设置页未学习 vscode 样式」里能静态验的那一半＝信息架构（分类分组）。
 */
import { describe, it, expect } from 'vitest';
import { settingsGroupOf, groupSettingRows, SETTINGS_GROUPS } from '../../src/canvas/settingsGroups';
// F12／U11：TOC 图标表＝渲染层那颗（⛔ 在测试里另抄一份图标名——认的是主人自己那张表）。
import { GROUP_ICON } from '../../src/app/SettingsWorkbench';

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

  it('分组表覆盖 10 族且 id 唯一（渲染层的 GROUP_LABEL 按它配）', () => {
    expect(SETTINGS_GROUPS.length).toBe(10);
    expect(new Set(SETTINGS_GROUPS.map((g) => g.id)).size).toBe(10);
  });

  // F12／U11：第九族＝名册加了族而渲染层漏配图标＝TOC 念得出族名・图标位空白（用户看到的是缺图标）。
  // 这把尺的射程＝名册每颗 id 在图标表里有格（⛔ 反向问：图标表多名＝清理时留下的旧族，另有人管）。
  it('TOC 图标表⛔ 漏族（名册每颗 id 都要有 glyph——防 F12 那一族的空图标脸）', () => {
    const missing = SETTINGS_GROUPS.filter((g) => !GROUP_ICON[g.id])
      .map((g) => `${g.id}（label「${g.label}」在册而图标表查无此颗）`);
    expect(missing, `名册涨了族而图标表没跟上：${missing.join(' / ')}`).toEqual([]);
  });

  // F12／U11：keybindings 那族**没有配置键**（行由命令注册表投影）——它只许出现在名册里，
  // ⛔ 被 settingsGroupOf 命中：一旦有键归到它，面板分类栏会把它当计数族念（两颗口径打架）。
  it('keybindings 族⛔ 吃配置键（名册有位置・分组流里没行——与 window/editor 的独立副段同形）', () => {
    for (const k of ['compile.topModule', 'sandbox.gridSize', 'bindings.policy', 'agent.backend',
      'mcp.allowOutsideProject', 'grants.x', 'audit.x', 'window.openFoldersInNewWindow',
      'editor.fontSize', 'files.autoSave', 'language', 'workbench.keybindings.X']) {
      expect(settingsGroupOf(k), `${k} 不许归进 keybindings`).not.toBe('keybindings');
    }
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
