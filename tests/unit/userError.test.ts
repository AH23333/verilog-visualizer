import { describe, expect, it, beforeEach } from 'vitest';
import { setLocaleForTest } from '../../src/i18n';
import { userError, userErrorInline, userErrorLine } from '../../src/app/userError';

beforeEach(() => setLocaleForTest('zh-CN'));

describe('R1040：用户错误翻译层', () => {
  it('ENTRY_UNREADABLE：主句给文件名和下一步，原始码只进 detail', () => {
    const e = userError('[ENTRY_UNREADABLE] 入口文件读不到：adder.v（可能刚被改名或删掉；重新选一次源）', 'explorer');
    expect(e.title).toBe('入口源码读不到');
    expect(e.message).toContain('adder.v');
    expect(e.action).toContain('资源管理器');
    expect(e.detail).toContain('[ENTRY_UNREADABLE]');
    expect(`${e.title}${e.message}${e.action}`).not.toContain('[ENTRY');
  });

  it('BINDING_MISSING：说清哪个模块没绑定，并指向「部件绑定」', () => {
    const e = userError('[BINDING_MISSING] 模块「gates」（在 top.v）未录入绑定配置：用工具条「部件绑定」弹窗录入', 'problem');
    expect(e.title).toBe('部件还没有绑定');
    expect(e.message).toContain('gates');
    expect(e.message).toContain('top.v');
    expect(e.action).toContain('部件绑定');
    expect(e.message).not.toContain('[BINDING');
  });

  it('未知错误码：主句不留开发码，动作告诉用户重试/看详情', () => {
    const e = userError('[SOMETHING_ELSE] 模块「x」绑定为「bad」：不支持的绑定目标', 'problem');
    expect(e.title).toBe('操作没有完成');
    expect(e.message).toBe('系统返回了一个错误，详细信息已收起。');
    expect(e.action).toContain('按提示');
    expect(e.detail).toContain('[SOMETHING_ELSE]');
  });

  it('API_SURFACE_DENIED：说明没有写入，并指向 .vv/api.json', () => {
    const e = userError('[API_SURFACE_DENIED] host.initProject 在这份工程里被裁掉了 rpc 端点：生效账＝x/.vv/api.json', 'home');
    expect(e.title).toBe('当前工程没有开放这个操作');
    expect(e.message).toContain('没有写入任何文件');
    expect(e.action).toContain('.vv/api.json');
  });

  it('createFile 父目录不在：⛔ 叫用户刷新，直接说先选/新建文件夹', () => {
    const e = userError('[API_NOT_FOUND] createFile 没建：父目录不在（D:\\p\\bad）——建夹是 createFolder 的活', 'explorer');
    expect(e.title).toBe('文件没能新建');
    expect(e.message).toContain('文件夹不存在');
    expect(e.action).toContain('新建文件夹');
    expect(e.action).not.toContain('刷新');
  });

  it('OS 权限错误：翻成权限话术，⛔ 把 os error 5 留在主句', () => {
    const e = userError('此目录没能读出来：os error 5: Access is denied.', 'explorer');
    expect(e.title).toBe('没有权限访问');
    expect(e.message).toContain('权限');
    expect(e.message).not.toContain('os error');
    expect(e.action).toContain('权限');
  });

  it('普通错误原样保留主句，但仍给下一步动作', () => {
    const e = userError('自定义校验错误', 'editor');
    expect(e.title).toBe('文件打开失败');
    expect(e.message).toBe('自定义校验错误');
    expect(e.action).toBeTruthy();
  });

  it('解析 userErrorInline：普通 Problems 句不套动作；带码句翻人话', () => {
    expect(userErrorInline('模块端口位宽不匹配', 'problem')).toBe('模块端口位宽不匹配');
    const line = userErrorInline('[ENTRY_UNREADABLE] 入口文件读不到：adder.v（可能刚被改名或删掉；重新选一次源）', 'problem');
    expect(line).toContain('adder.v');
    expect(line).toContain('资源管理器');
    expect(line).not.toContain('[ENTRY');
  });

  it('93-1：中文「拒绝访问」与 eacces 在 inline 出口和错误卡同判据', () => {
    for (const raw of ['拒绝访问：C:\\proj\\x.v', 'eacces: open failed', 'permission denied']) {
      const card = userError(raw, 'problem');
      const inline = userErrorInline(raw, 'problem');
      expect(card.title, `错误卡认权限形：${raw}`).toBe('没有权限访问');
      expect(inline, `inline 出口也要翻：${raw}`).toBe(userErrorLine(raw, 'problem'));
      expect(inline, `inline 出口不该原样漏开发串：${raw}`).not.toBe(raw);
    }
  });
});
