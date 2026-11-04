/**
 * R200／#115：agent 后端名册与"这台机器跑得动哪几颗"那颗判据的证人。
 *
 * 缺陷本体：`AgentHost.configure` 在 `src/**` 零调用点＝两壳只能跑 mock 罐头，而面板抬头恒定写"AI 助手"、
 * 每一行前缀逐字写 `AI:`——屏幕上那句话为假，且用户没有任何入口去改。
 * 这一档管两件事：① 名册是**一份**（`shared/agentBackends.json`，桌面 `agent.rs::availability_rows_with` 吃同一份）；
 * ② 可用性判据纯（三颗注入，⛔ spawn／⛔ 读全局）。
 * R344（用户硬尺②）：扩展壳 agent 运行时（agentRuntime.ts 那两测：读数/设置应用）整颗摘除——
 * 运行时消费＝桌面壳单侧（cargo 钉）；本档只守 shared 名册与判据层（桌面照吃）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_BACKENDS, availabilityRows, splitPathDirs, backendRow } from '../../shared/agentBackends';

const REPO = join(__dirname, '..', '..');
const table = JSON.parse(readFileSync(join(REPO, 'shared', 'agentBackends.json'), 'utf8')) as {
  backends: Array<{ id: string; label: string; envKey: string; bin: string; always: boolean; why: string }>;
  availabilityCases: Array<{ name: string; env: Record<string, string>; path: string; sep: string; exists: string[]; expect: string[] }>;
};

const asEnv = (o: Record<string, string>): NodeJS.ProcessEnv => ({ ...o } as NodeJS.ProcessEnv);

describe('agent 后端名册与可用性（R200／#115；R344 后＝shared 层单侧证人）', () => {
  it('名册四颗齐备，且与名册逐颗相等（⛔ 第二份名册）', () => {
    // Agent 地基线批①名册加员 opencode（3→4）；桌面那头由 cargo 同尺钉（agent.rs 颗数断言）。
    expect(AGENT_BACKENDS.length, '名册颗数漂了＝面板、桌面那张可执行表要一起改').toBe(4);
    expect(table.backends.map((b) => b.id).sort(), 'JSON 与 TS 读到的不是同一份？').toEqual([...AGENT_BACKENDS.map((b) => b.id)].sort());
    for (const b of table.backends) {
      for (const k of ['id', 'label', 'envKey', 'bin', 'why'] as const) {
        expect(String(b[k] ?? '').trim().length, `${b.id} 的 ${k} 是空的＝面板只能说一句没内容的话`).toBeGreaterThan(0);
      }
    }
    expect(backendRow('nope'), '查无此颗该交回 undefined（交回一颗假的＝面板会列出个不存在的后端）').toBeUndefined();
  });

  it('两壳吃同一张 availabilityCases：TS 这一头逐案对得上（桌面那头由 cargo 钉）', () => {
    expect(table.availabilityCases.length, '案数掉到 4 以下＝这把尺在静默空跑').toBeGreaterThanOrEqual(4);
    for (const c of table.availabilityCases) {
      const isWindows = c.sep === ';';
      const got = availabilityRows(asEnv(c.env), c.path, (p) => c.exists.includes(p), isWindows)
        .filter((r) => r.available).map((r) => r.id);
      expect(got, `案「${c.name}」TS 这头对不上夹具期望`).toEqual(c.expect);
    }
  });

  it('PATH 拆分与"env 是决定性的"两条都反得过来（⛔ 只验正向）', () => {
    expect(splitPathDirs('/a:/b', false), 'posix 拆分形状漂了').toEqual(['/a', '/b']);
    expect(splitPathDirs('C:\\a;D:\\b', true), 'win 拆分形状漂了').toEqual(['C:\\a', 'D:\\b']);
    // env 指到不存在的路径 ⇒ 这颗不可选，即使 PATH 里就有同名（那条覆盖是决定性的）
    const rows = availabilityRows(asEnv({ VV_AIDER_BIN: '/nope/aider' }), '/usr/bin', (p) => p === '/usr/bin/aider', false);
    expect(rows.find((r) => r.id === 'aider')?.available, 'env 覆盖指空而照选＝"我说了跑不起来的那颗"被悄悄换成能跑的').toBe(false);
    // 反向正件：不设 env 时 PATH 里有就算可用（⛔ 把上面那条禁项做成"永远不可用"）
    const ok = availabilityRows(asEnv({}), '/usr/bin', (p) => p === '/usr/bin/aider', false);
    expect(ok.find((r) => r.id === 'aider')?.available, 'PATH 里有却说不可用＝面板把能跑的后端藏了').toBe(true);
  });
  // R344（用户硬尺②）：那两测（agentReadout 读数／applyBackendFromSettings 设置应用）随
  // extension/src/agentRuntime.ts 整颗摘除——运行时消费＝桌面壳单侧（cargo 钉）。
});

