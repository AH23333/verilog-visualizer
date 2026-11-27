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
  // R579（AI 面板首轮实测实锤）：桌面面板那颗后端读数写的是 `助手 · opencode（Agent 地基线）`——
  // 「地基线」＝我们内部批次代号，用户在屏幕上读到的是句黑话（R200 名册落盘时把开发期注释当文案了）。
  // 修＝名册文案改成人话（label「opencode（Agent 主运行时）」）；这颗钉防复发：⛔ 任何上屏串
  // （label／why／扩展壳镜像的 enum 文案／夹具案名）再夹带批次代号。判据只认「代号形状」，
  // ⛔ 扩到正文注释（注释里写批次号是记账纪律，与上屏无关）。
  // 纪律：⛔ 把上屏串里的判据做宽——`R200／#139` 这种**票号引用**是本产品的记账口径（错误句里带出处
  // 是用户定的规矩），不是批次代号；本尺只咬「批次代号家族」这一形状。
  const INTERNAL_CODENAME = /地基线|深巡|梯队|批[①②③④⑤]|号档[甲乙丙]/;
  it('名册上屏文案⛔ 夹带内部批次代号（R579 钉：用户读到的是黑话）', () => {
    for (const b of table.backends) {
      for (const k of ['label', 'why'] as const) {
        expect(INTERNAL_CODENAME.test(b[k]), `${b.id} 的 ${k}「${b[k]}」把内部批次代号端上了屏`).toBe(false);
      }
    }
    for (const c of table.availabilityCases) {
      expect(INTERNAL_CODENAME.test(c.name), `夹具案名「${c.name}」夹带批次代号（案名会进测试报告与面板文案）`).toBe(false);
    }
    // 扩展壳那份镜像（VS Code 设置项 enum 文案）同尺——两壳各说各话正是这条钉的另一半。
    for (const file of ['package.nls.json', 'package.nls.zh-cn.json']) {
      const nls = JSON.parse(readFileSync(join(REPO, 'extension', file), 'utf8')) as Record<string, string>;
      for (const [k, v] of Object.entries(nls)) {
        if (!k.startsWith('vv.config.verilogViz.agent.backend.label')) continue;
        expect(INTERNAL_CODENAME.test(v), `${file} 的 ${k}「${v}」夹带批次代号`).toBe(false);
      }
    }
    // 桌面壳那半（R579 实测的第二处上屏黑话）：agent.rs 往对话里 emit 的那句须知是**整串进消息气泡**的
    // 用户面文案，烙在 exe 里（include_str!/字面量），改一处⛔ 靠前端重编生效——所以要一颗码面钉看着它。
    // 判据只咬**引号包住的串**（注释里写批次号是记账纪律，与上屏无关，⛔ 连坐）。
    const agentRs = readFileSync(join(REPO, 'src-tauri', 'src', 'agent.rs'), 'utf8');
    const offenders = (agentRs.match(/"[^"\n]*"/g) ?? []).filter((s) => INTERNAL_CODENAME.test(s));
    expect(offenders, `agent.rs 的字符串字面量里夹着批次代号，会整串上屏：${offenders.slice(0, 2).join(' ｜ ')}`).toEqual([]);
  });
  // R344（用户硬尺②）：那两测（agentReadout 读数／applyBackendFromSettings 设置应用）随
  // extension/src/agentRuntime.ts 整颗摘除——运行时消费＝桌面壳单侧（cargo 钉）。
});

