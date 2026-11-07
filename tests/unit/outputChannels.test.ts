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
} from '../../src/app/outputChannels';
import type { AgentEvent } from '../../src/lib/host/agentHost';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

afterEach(() => { resetAgentChannelForTest(); });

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
