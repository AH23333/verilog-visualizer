/**
 * R200／#115：agent 后端名册与"这台机器跑得动哪几颗"那颗判据的证人。
 *
 * 缺陷本体：`AgentHost.configure` 在 `src/**` 零调用点＝两壳只能跑 mock 罐头，而面板抬头恒定写"AI 助手"、
 * 每一行前缀逐字写 `AI:`——屏幕上那句话为假，且用户没有任何入口去改。
 * 这一档管三件事：① 名册是**一份**（`shared/agentBackends.json`，桌面 `agent.rs::availability_rows_with` 吃同一份）；
 * ② 可用性判据纯（三颗注入，⛔ spawn／⛔ 读全局）；③ 那颗读数⛔ 把密钥原值交出去。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_BACKENDS, availabilityRows, splitPathDirs, backendRow } from '../../shared/agentBackends';
import { agentReadout, applyBackendFromSettings, backendExecutable, getAgentState, setAgentConfig, type AgentBackend } from '../../extension/src/agentRuntime';

const REPO = join(__dirname, '..', '..');
const table = JSON.parse(readFileSync(join(REPO, 'shared', 'agentBackends.json'), 'utf8')) as {
  backends: Array<{ id: string; label: string; envKey: string; bin: string; always: boolean; why: string }>;
  availabilityCases: Array<{ name: string; env: Record<string, string>; path: string; sep: string; exists: string[]; expect: string[] }>;
};

const asEnv = (o: Record<string, string>): NodeJS.ProcessEnv => ({ ...o } as NodeJS.ProcessEnv);

describe('agent 后端名册与可用性（R200／#115）', () => {
  it('名册三颗齐备，且那颗 TS 可执行表与名册逐颗相等（⛔ 第二份名册）', () => {
    expect(AGENT_BACKENDS.length, '名册颗数漂了＝面板、两壳那张可执行表要一起改').toBe(3);
    expect(table.backends.map((b) => b.id).sort(), 'JSON 与 TS 读到的不是同一份？').toEqual([...AGENT_BACKENDS.map((b) => b.id)].sort());
    for (const b of table.backends) {
      for (const k of ['id', 'label', 'envKey', 'bin', 'why'] as const) {
        expect(String(b[k] ?? '').trim().length, `${b.id} 的 ${k} 是空的＝面板只能说一句没内容的话`).toBeGreaterThan(0);
      }
      // 那颗 `backendExecutable`（#139 定死的表）与名册必须同键同名：漂移＝选了 aider 起的是别的东西
      expect(backendExecutable(b.id as AgentBackend, {}), `${b.id}：表里的可执行名与名册分家`).toBe(b.bin);
      expect(backendExecutable(b.id as AgentBackend, asEnv({ [b.envKey]: '/opt/x' }) as NodeJS.ProcessEnv), `${b.id}：env 覆盖键名分家`).toBe('/opt/x');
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

  it('那颗读数说得出"谁在答"，且⛔ 把密钥原值带出去', () => {
    setAgentConfig('claude', { model: 'sonnet', apiKey: 'sk-secret-do-not-echo' });
    const r = agentReadout(asEnv({}), false);
    expect(r.backend, '抬头那颗真值读不到＝面板照旧只能说 AI').toBe('claude');
    expect(r.apiKeyPresent).toBe(true);
    expect(JSON.stringify(r), '⛔ 把密钥值交进 status（与 argsDigest 同一条底线）').not.toContain('sk-secret');
    expect(r.rows.map((x) => x.id), 'rows 必须是名册那三颗').toEqual(AGENT_BACKENDS.map((b) => b.id));
    setAgentConfig('mock', {});
    expect(agentReadout(asEnv({}), false).backend).toBe('mock');
    expect(agentReadout(asEnv({}), false).apiKeyPresent, '没填密钥要说 false，⛔ 留个 null 让界面自己猜').toBe(false);
  });

  it('设置里那颗键真的换得到后端；名单外一律不动当前那颗（R200／#115 后半＝那颗键有消费者）', () => {
    // 名单内＝应用。⚠ 一次改设置⛔ 把 model／apiKey 抹平——那颗键只管"谁在答"（#121／#136 那一族的反面：写了没人吃；
    // 这里是"吃了但嚼坏了别的"，两种都要防）。
    setAgentConfig('mock', { model: 'keepme', apiKey: 'sk-keep' });
    expect(applyBackendFromSettings('aider'), '名单内那颗没被应用＝设置照旧是摆设').toEqual({ applied: true, backend: 'aider' });
    const st = getAgentState();
    expect(st.backend).toBe('aider');
    expect(st.config.model, '改后端把模型名抹掉了＝用户下次得重填').toBe('keepme');
    expect(agentReadout(asEnv({}), false).apiKeyPresent, '改后端把密钥抹平了').toBe(true);
    // 名单外／缺席／非字符串＝**不动**当前那颗。那句"没认"归 `getConfig` 的 `ignored` 出口（屏幕与角标已有那一格），
    // ⛔ 在这里静默折回 mock：那等于屏幕上那句"谁在答"由一次打字错误决定。
    for (const junk of ['Aider', '', 'gpt', undefined, 7, null]) {
      expect(applyBackendFromSettings(junk).applied, `名单外那颗 ${String(junk)} 被收下了`).toBe(false);
      expect(getAgentState().backend, `那颗 ${String(junk)} 把后端顶掉了`).toBe('aider');
    }
    // 名册三颗都要进得来（枚举臂与名单分家＝桌面能选而扩展不认，#139 那族的另一副脸）
    for (const b of AGENT_BACKENDS) expect(applyBackendFromSettings(b.id).applied, `名册里那颗 ${b.id} 进不来`).toBe(true);
    setAgentConfig('mock', {});
  });
});
