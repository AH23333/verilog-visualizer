// ============================================================================
// R528（20 号档·2026-11-21）「manifest 批」判据（X14/X15/X16）：
//  · X14：activationEvents=onStartupFinished——任意工作区启动即全量 activate
//    ＋开 MCP 命名管道（随手开个文本工程也起七棵树）。修法＝收窄到
//    workspaceContains（.v/.sv/.vh/.djs 四条）；命令/视图/自定义编辑器的
//    激活事件由宿主按 contributes 自动生成（engines ^1.100 ≥ 1.74），
//    非 Verilog 工作区保持安静、Verilog 工作区启动即激活。
//  · X15：verilogViz.agent.backend 扩展壳零消费（R344 摘 AI 面）但 manifest
//    声明还在＝VS Code 用户改了永远没反应。修法＝description 注「仅桌面版
//    生效」双语各一（⛔ 摘键——桌面壳读同一份工程设置，manifest 声明给
//    VS Code 侧留 enum 校验，R344 的登记是有意保留）。
//  · X16：ctrl+f5 绑 compileAndShow 夺宿主核心缺省键「运行而不调试」
//    ——装了调试器的 .v 用户按 Ctrl+F5 想跑调试、弹出画布。修法＝
//    改绑 ctrl+alt+f5（宿主无缺省绑定），命令与 when 原样。
// ============================================================================
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string => readFileSync(join(__dirname, '..', '..', p), 'utf8');

describe('X14：activationEvents 收窄到 workspaceContains（旧 onStartupFinished＝任意工作区全量激活＋开管）', () => {
  it('onStartupFinished 灭绝；.v/.sv/.vh/.djs 四条 workspaceContains 各在场', () => {
    const pkg = JSON.parse(read('extension/package.json'));
    const ev: string[] = pkg.activationEvents;
    expect(Array.isArray(ev) && ev.length > 0, 'activationEvents 整个被摘空＝Verilog 工作区里也没人拉起扩展了').toBe(true);
    expect(ev, 'onStartupFinished 复辟＝随手开个文本工程又全量 activate＋开 MCP 管道（X14 正身）').not.toContain('onStartupFinished');
    expect(ev, '少 .v 那条＝Verilog 工作区里该激活的也不激活了').toContain('workspaceContains:**/*.v');
    expect(ev, '少 .sv 那条＝SystemVerilog 工程被漏在域外').toContain('workspaceContains:**/*.sv');
    expect(ev, '少 .vh 那条＝头文件工程被漏在域外').toContain('workspaceContains:**/*.vh');
    expect(ev, '少 .djs 那条＝电路文档工程只靠 onCustomEditor 兜底，树/编译历史不在场').toContain('workspaceContains:**/*.djs');
  });
});

describe('X15：agent.backend 扩展壳零消费的诚实注记（⛔ 摘键——桌面壳读同一份工程设置）', () => {
  it('manifest 声明保留（承 R344 登记/tauriMirror 那颗钉）＋nls 双语各注「仅桌面版生效」', () => {
    const pkg = JSON.parse(read('extension/package.json'));
    expect(pkg.contributes.configuration.properties['verilogViz.agent.backend'], '声明保留＝桌面壳消费同一份工程设置时 VS Code 侧仍有 enum 校验（摘键＝翻 R344 有意保留的登记）').toBeTruthy();
    const nlsEn: Record<string, string> = JSON.parse(read('extension/package.nls.json'));
    const nlsZh: Record<string, string> = JSON.parse(read('extension/package.nls.zh-cn.json'));
    expect(nlsEn['vv.config.verilogViz.agent.backend'], '英文侧没说实话＝VS Code 用户改了永远没反应还不知道为什么').toContain('only takes effect in the desktop app');
    expect(nlsZh['vv.config.verilogViz.agent.backend'], '中文侧同款注记').toContain('仅桌面版生效');
  });
});

describe('X16：ctrl+f5 ⛔ 夺宿主「运行而不调试」核心缺省键——改绑 ctrl+alt+f5', () => {
  it('compileAndShow 改绑 ctrl+alt+f5（when 原样随行）；全键位册无 ctrl+f5', () => {
    const pkg = JSON.parse(read('extension/package.json'));
    const kbs: { command: string, key: string, when?: string }[] = pkg.contributes.keybindings;
    const hit = kbs.find((k) => k.command === 'verilogViz.compileAndShow');
    expect(hit, '命令还在键位册里（X16 是改绑不是摘绑——可发现性保留）').toBeTruthy();
    expect(hit?.key, '改绑后的键＝ctrl+alt+f5（宿主无缺省绑定）').toBe('ctrl+alt+f5');
    expect(hit?.when, '限定 .v/.sv/.vh 焦点的 when 原样带过去').toMatch(/resourceExtname/);
    expect(kbs.some((k) => k.key === 'ctrl+f5'), 'ctrl+f5 复辟＝又去夺「运行而不调试」（X16 正身）').toBe(false);
  });
});
