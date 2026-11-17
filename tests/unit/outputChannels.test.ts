/**
 * UI 拉齐批 B62 闸：输出多通道——
 *  ① formatAgentEvent 排版（text 原样⛔ 加头／tool_use/shell〔stdout+stderr+exitCode 三件套〕／
 *     file_edit/error/done/rewound 各带方括头／approval＝null〔浮卡的脸在它家〕）；
 *  ② agent 台账（window 事件真链——text 入账＋订户被叫／容量帽头部截断＋帽话／清空＋退订）；
 *  ③ 系统通道排版（`[hh:mm:ss] [severity] 文本`＋新→旧序随账）；
 *  ④ BottomPanel 接线钉（通道选择器锚／分路 Clear〔系统禁用指路铃铛〕／空脸分路／channelRaw
 *    进两 effect deps）＋en 键。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  formatAgentEvent, agentChannelText, subscribeAgentChannel, clearAgentChannel,
  systemChannelText, resetAgentChannelForTest,
  publishCompileLive, compileLiveText, compileLiveRunning, subscribeCompileLive, clearCompileLive, resetCompileLiveForTest,
} from '../../src/app/outputChannels';
import type { AgentEvent } from '../../src/lib/host/agentHost';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

afterEach(() => { resetAgentChannelForTest(); resetCompileLiveForTest(); });

/** 装 window 假桩捕 message 监听（agentHost 总线真链——⛔ 绕过它喂事件）。
 *  ⚠ agentHost 的 installed 是一次性模块旗（⛔ 跨用例重挂）——全档共用一颗桩，
 *  各用例的隔离由 resetAgentChannelForTest 管（缓冲/订户清，bus 监听留）。 */
let busHandler: ((e: { data: unknown }) => void) | null = null;
(globalThis as Record<string, unknown>).window = {
  addEventListener: (_name: string, fn: (e: { data: unknown }) => void) => { busHandler = fn; },
};
const fire = (d: unknown): void => { busHandler?.({ data: d }); };
const ev = (e: unknown): { vvh: 'push'; op: 'agent'; event: unknown } => ({ vvh: 'push', op: 'agent', event: e });

describe('B62 ①：formatAgentEvent 排版', () => {
  const base = { sessionId: 's1' };
  it('text 原样（流式散文⛔ 加前缀炸行）；approval＝null（浮卡的脸在它家）', () => {
    expect(formatAgentEvent({ ...base, type: 'text', text: '我看一下 ' })).toBe('我看一下 ');
    expect(formatAgentEvent({ ...base, type: 'approval', title: '跑 shell' })).toBeNull();
  });
  it('tool_use/shell/file_edit/error/done/rewound 各带方括头', () => {
    expect(formatAgentEvent({ ...base, type: 'tool_use', tool: 'shell' })).toBe('\n[tool] shell\n');
    expect(formatAgentEvent({ ...base, type: 'shell', command: 'pnpm test', stdout: 'ok\n', exitCode: 0 } as AgentEvent))
      .toBe('\n$ pnpm test\nok\n\n(exit 0)\n');
    expect(formatAgentEvent({ ...base, type: 'shell', command: 'x', stderr: 'boom', exitCode: 1 } as AgentEvent))
      .toBe('\n$ x\n\n[stderr] boom\n(exit 1)\n');
    expect(formatAgentEvent({ ...base, type: 'file_edit', path: 'rtl/u.v' })).toBe('[edit] rtl/u.v\n');
    expect(formatAgentEvent({ ...base, type: 'error', message: '超时' })).toBe('[error] 超时\n');
    expect(formatAgentEvent({ ...base, type: 'done' })).toBe('[done]\n');
    expect(formatAgentEvent({ ...base, type: 'rewound', cpId: 3, code: { restored: 2, removed: 1 } })).toBe('[rewound] 检查点 #3（恢复 2／移除 1）\n');
    expect(formatAgentEvent({ ...base, type: 'rewound', cpId: 3, codeError: '盖不回' })).toBe('[rewound] 检查点 #3（恢复失败：盖不回）\n');
  });
});

describe('B62 ②：agent 台账（window 总线真链）', () => {
  it('text 入账＋订户被叫；approval 不上屏；清空归零＋再订止听', () => {
    let ticks = 0;
    const off = subscribeAgentChannel(() => { ticks += 1; });
    fire(ev({ sessionId: 's1', type: 'text', text: '分析中' }));
    fire(ev({ sessionId: 's1', type: 'approval', title: 'x' }));
    expect(agentChannelText()).toBe('分析中');
    expect(ticks).toBe(1);
    clearAgentChannel();
    expect(agentChannelText()).toBe('');
    expect(ticks).toBe(2);
    off();
    fire(ev({ sessionId: 's1', type: 'text', text: '又来' }));
    expect(ticks).toBe(2);   // 退订后⛔ 再吵
  });
  it('容量帽＝头部截断＋帽话（⛔ 静默丢——search.rs 同族）', () => {
    subscribeAgentChannel(() => { /* 装 tap */ });
    const chunk = 'x'.repeat(200 * 1024);
    fire(ev({ sessionId: 's1', type: 'text', text: chunk }));
    fire(ev({ sessionId: 's1', type: 'text', text: chunk }));
    const text = agentChannelText();
    expect(text.startsWith('[更早的输出按容量帽截断]\n')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(256 * 1024);
  });
});

describe('B62 ③：系统通道排版', () => {
  it('[hh:mm:ss] [severity] 文本＋序随账', () => {
    const at = new Date(2026, 10, 7, 9, 5, 3).getTime();
    const out = systemChannelText([
      { id: 1, text: '保存失败', severity: 'error', at },
      { id: 2, text: '索引就绪', severity: 'info', at: at + 1000 },
    ]);
    expect(out).toBe('[09:05:03] [error] 保存失败\n[09:05:04] [info] 索引就绪');
  });
});

describe('B62 ④：接线钉', () => {
  const bp = readFile('src/app/BottomPanel.tsx');
  it('通道选择器锚＋三路词表＋切换查找归零', () => {
    expect(bp).toContain('data-workbench-output-channel');
    expect(bp).toContain("<option value=\"compile\">{t('编译')}</option>");
    expect(bp).toContain("<option value=\"agent\">{t('Agent')}</option>");
    expect(bp).toContain("<option value=\"system\">{t('系统通知')}</option>");
    expect(bp).toContain('setOutChannel(e.target.value as OutputChannel); setOutActive(0);');
  });
  it('分路 Clear（系统禁用指路铃铛⛔ 代清别家的账）＋空脸分路＋channelRaw 进两 effect deps', () => {
    expect(bp).toContain("if (outChannel === 'agent') clearAgentChannel();");
    expect(bp).toContain("t('系统通知的账本在通知中心——到铃铛那里清。')");
    expect(bp).toContain("t('还没有 agent 输出——AI 面板跑一轮就会记到这里。')");
    expect(bp).toContain("t('还没有系统通知。')");
    expect(bp).toContain('}, [outCur, outQuery, snap, channelRaw]);');
    expect(bp).toContain('}, [snap, tab, outQuery, channelRaw]);');
    const en = readFile('src/i18n/en.ts');
    for (const k of ["'编译': 'Compile'", "'系统通知':", "'输出通道':", "'系统通知的账本在通知中心——到铃铛那里清。':"]) {
      expect(en.includes(k), `en.ts 缺键：${k}`).toBe(true);
    }
  });
});

// ── 用户反馈⑤（2026-11-16）：.v 编译输出进底面板——「运行」钮一按，Output tab 流式直播编译日志 ──
// 缺陷单：编译日志只在画布自己的抽屉里（用户原话「.v 编译仍不在终端显示而在自己面板」）。
// 修法四面：
//   ① 直播台账（模块级——BottomPanel 关面板期间不丢流，agentChannel 同形）：publish/读/订/清/复位；
//   ② useHostCompile 把 (yosysLog, compiling) 全文发布（画布抽屉原样——standalone 页唯一日志脸）；
//   ③ BottomPanel compile 臂＝直播优先、留档兜底；档案前进且不在编译＝直播让位（留档＝跨窗正本）；
//   ④ SourcePanel 运行钮派 vv-panel-focus-output→壳开底面板切 Output tab（受控 tab 同一颗）。
describe('用户反馈⑤：编译日志直播进底面板（运行钮→Output tab 流式）', () => {
  it('⑤① 直播台账：发布/读/订/清/退订止吵（模块台账——关面板不丢流）', () => {
    let ticks = 0;
    const off = subscribeCompileLive(() => { ticks += 1; });
    publishCompileLive('正在编译… top.v\n', true);
    expect(compileLiveText()).toBe('正在编译… top.v\n');
    expect(compileLiveRunning()).toBe(true);
    expect(ticks).toBe(1);
    publishCompileLive('正在编译… top.v\nyosys> read_verilog\n', false);
    expect(compileLiveText()).toBe('正在编译… top.v\nyosys> read_verilog\n');
    expect(compileLiveRunning()).toBe(false);
    expect(ticks).toBe(2);
    clearCompileLive();
    expect(compileLiveText()).toBe('');
    expect(ticks).toBe(3);
    off();
    publishCompileLive('再来', true);
    expect(ticks).toBe(3);   // 退订后 ⛔ 再吵
  });

  it('⑤② useHostCompile 发布接线：(yosysLog, compiling) 全文发布进直播通道', () => {
    const hook = readFile('src/canvas/useHostCompile.ts');
    expect(hook, '发布 effect（每拍全文——流式行进 Output tab）')
      .toContain('publishCompileLive(yosysLog, compiling)');
  });

  it('⑤③ BottomPanel 接线：compile 臂直播优先留档兜底＋档案前进让位（跨窗诚实）', () => {
    const bp = readFile('src/app/BottomPanel.tsx');
    expect(bp, '面板随开订阅直播（关面板不丢流——重开接上台账现值）')
      .toContain('subscribeCompileLive(() => setLiveText(compileLiveText()))');
    expect(bp, 'compile 臂＝直播优先、留档兜底（in-flight 流式；无直播＝.vv/logs 留档）')
      .toContain("outChannel === 'compile' ? (compileLiveRunning() || liveText !== '' ? liveText : outLog)");
    expect(bp, '档案前进且不在编译＝直播让位（留档＝跨窗正本——本窗直播 ⛔ 装新）')
      .toContain('if (advanced && !compileLiveRunning()) clearCompileLive();');
    // 清空语义原样（直播期间清＝视图级清——outLogShown 一行不动，B51 既有钉在 outputClear 闸咬着）。
    expect(bp).toContain("const outLogShown = outChannel === 'compile' && outCleared ? '' : channelRaw;");
  });

  it('⑤④ 运行钮伴开：SourcePanel 派 vv-panel-focus-output→壳开面板切 Output tab', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '运行钮派伴开事件（存盘成功才派——与开画布同拍）')
      .toContain("new CustomEvent('vv-panel-focus-output')");
    expect(shell, '壳侧监听（panelOpen/panelTab 受控主人——setPanelOpen/setPanelTab 同一颗）')
      .toContain("window.addEventListener('vv-panel-focus-output', on)");
    expect(shell, '卸载摘监听').toContain("window.removeEventListener('vv-panel-focus-output', on)");
    expect(shell, '开面板主人：开底面板＋切 Output tab').toMatch(/const on = \(\): void => \{ setPanelOpen\(true\); setPanelTab\('output'\); \};/);
  });
});
