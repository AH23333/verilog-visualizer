/**
 * R513 闸（15 号档甲 F21/F22·ChatPanel 休眠脸族）：
 *  F21 run 不可停、卸载不退订 → 每轮 AbortController 进 host.run 第 4 参（停止/卸载当场
 *   摘订阅＋resolve，⛔ 悬挂到轮终）＋停止钮（真杀尽 desktopAgentAbort 诚实三态＋诊断——
 *   AIPanel 同句同帽）＋卸载即停（关浮球＝停轮：本面板无线程持久化，关门放跑＝输出永久
 *   无头——F1 同款病）＋⏹ 已停止收场脸（停了不是失败了）。
 *  F22 事件面对表落后（休眠 rot）→ configure cast 用 AgentBackend 真型（旧字面量缺
 *   'opencode'）＋tool_use/approval/done 三分支补齐＋句子主人抽共用件 agentEventLines
 *   （两脸一份真源——⛔ 再抄一遍）。
 *  顺刀：流内增量在工具边界丢字（旧形 `buf = ''` 直接蒸发——agent 先说一段再调工具，那段话没了）。
 * 尺法：共用件行为级（真 import 真跑，i18n 恒等 mock——占位符不插值，断言只咬键面子串）＋
 *  两脸接线源码钉（node 无 jsdom——aiPanelPolish 手法）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/i18n', () => ({ t: (key: string) => key }));

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

import { errorLine, approvalPointerLine, doneFailureLine } from '../../src/app/agentEventLines';

describe('R513：共用翻译件 agentEventLines（F22——两脸一份真源）', () => {
  it('① errorLine：消息在场照述；缺席＝兜底句（⛔ 渲染出「⚠ undefined」）', () => {
    expect(errorLine({ message: 'boom' }), '消息在场＝原句照述（⚠ 前缀）').toBe('⚠ boom');
    expect(errorLine({}), '消息缺席＝兜底句（ChatPanel 旧形 ⚠ undefined 的修——AIPanel 兜底同句同主人）').toBe('⚠ agent error');
  });

  it('② approvalPointerLine：指路句带尾换行（AIPanel 文本块分行语义）；title 缺席落 tool（t 恒等 mock——占位符原样）', () => {
    const line = approvalPointerLine({ title: '跑测试' });
    expect(line, '指路句＝两脸同一把键（等待审批——审批浮卡在屏幕右下角）').toContain('等待审批：');
    expect(line, '尾换行在场（R500：后续正文另起一行；行面 pre-wrap 不可见零代价）').toMatch(/\n$/);
    expect(approvalPointerLine({ tool: 'bash' }), 'title 缺席落 tool（AIPanel ?? 链同形）').toContain('等待审批：');
  });

  it('③ doneFailureLine：错误轮（exitCode!=0＋message）才有字；成功轮/零文案＝null（⛔ 编一句冒充）', () => {
    expect(doneFailureLine({ exitCode: 1, message: '额度尽' }), '错误轮带原话＝失败脸（R1：result 帧文案照述）').toBe('⚠ 额度尽\n');
    expect(doneFailureLine({ exitCode: 0, message: 'x' }), '成功轮＝null（⛔ exitCode 闸摘了就把成功轮染成失败脸）').toBeNull();
    expect(doneFailureLine({ exitCode: 1 }), '零文案＝null（⛔ 编「未知错误」冒充后端原话）').toBeNull();
  });
});

describe('R513：ChatPanel 接线（F21 停止/卸载＋F22 对表补盲）——源码钉', () => {
  const chat = read('src/canvas/ChatPanel.tsx');
  const chatCode = stripComments(chat);

  it('④ F21 停止柄：AbortController 每轮新起＋signal 进 host.run 第 4 参（停止/卸载当场摘订阅 ⛔ 悬挂到轮终）', () => {
    expect(chatCode, '在飞轮停止柄（每轮新起——finally 清场）').toContain('useRef<AbortController | null>(null)');
    expect(chatCode, 'abortSignal 进 host.run 第 4 参（旧形不传＝停止/卸载只能等轮终）').toContain('}, undefined, ctl.signal);');
    expect(chatCode, '轮终清柄（⛔ 上一轮的停止柄被下一轮误 abort）').toContain('runCtlRef.current = null');
  });

  it('⑤ F21 停止钮＋卸载即停（关浮球＝停轮——本面板无线程持久化，关门放跑＝输出永久无头）', () => {
    expect(chatCode, '停止钮接线（busy 时亮——run 从此可停）').toContain('onClick={() => void stopRun()}');
    expect(chatCode, '停止钮文案＝⏹ 停止（AIPanel 停止钮同键）').toContain('⏹ {t(\'停止\')}');
    expect(chatCode, '卸载即停（effect 清理——旧形闭包滞留到轮终〔F10 悬挂则到关窗〕）').toContain('useEffect(() => () => { void stopRun(); }, []);');
  });

  it('⑥ F21 真杀回执诚实三态＋诊断（desktopAgentAbort——AIPanel 同句同帽）＋⏹ 已停止收场脸', () => {
    expect(chatCode, '真杀尽 desktopAgentAbort（先摘订阅再等回执——诚实三态）').toContain('desktopAgentAbort().then((v) => (v ? \'killed\' as const : \'no-channel\' as const))');
    expect(chatCode, '2s 帽（⛔ 回执挂住收尾——AIPanel 同帽）').toContain('setTimeout(() => r(\'timeout\'), 2000)');
    expect(chatCode, '「回执非真杀」诊断同句（AIPanel 同款——两脸一份诊断线）').toContain("'[ai] agent_oc_abort 回执非真杀：'");
    expect(chatCode, '停了不是失败了：⏹ 已停止行（AIPanel 徽章同句同键）').toContain('⏹ ${t(\'已停止\')}');
  });

  it('⑦ F22 cast 用 AgentBackend 真型（旧字面量缺 opencode 退役——名册有、类型没有＝说谎的窄化）', () => {
    expect(chatCode, 'cast＝AgentBackend 真型').toContain('configure(id as AgentBackend, {})');
    expect(chatCode, '旧字面量窄化退役（缺 opencode 那颗）').not.toContain("'mock' | 'aider' | 'claude'");
  });

  it('⑧ F22 tool_use/approval/done 三分支补齐（句子主人＝共用件 ⛔ 内联抄句）＋顺刀 flush（工具边界 ⛔ 丢字）', () => {
    expect(chatCode, 'tool_use 分支（旧形全盲——工具调用期一行反馈没有）').toContain("t('调用工具 {tool}…'");
    expect(chatCode, 'approval 分支吃共用件（指路句主人＝agentEventLines）').toContain('text: approvalPointerLine(e)');
    expect(chatCode, 'done 分支吃共用件（失败脸判据主人＝agentEventLines）').toContain('const line = doneFailureLine(e)');
    expect(chatCode, 'error 分支吃共用件（兜底句主人＝agentEventLines——旧形 ⚠ undefined）').toContain('text: errorLine(e)');
    expect(chatCode, '⛔ 内联抄句回潮（两脸各自抄＝下一处分叉）').not.toContain('等待审批：{title}');
    expect(chatCode, '顺刀：流内增量落账（旧形工具边界 buf=\'\' 直接丢字）').toContain('if (buf) { setLog((l) => [...l, { role: \'agent\', text: buf }]); buf = \'\'; }');
  });

  it('⑨ i18n：新键进 en 表（本批咬合——完备性闸之外再加一道）', () => {
    const en = read('src/i18n/en.ts');
    expect(en, '调用工具键在场（tool_use 分支的句子主人）').toContain("'调用工具 {tool}…': 'Calling tool {tool}…'");
  });
});

describe('R513：AIPanel 三臂改接共用件（F22——句子搬家非语义变更；零回归靠 aiPanelDoneFace/aiPanelMisc 行为级尺在跑）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);

  it('⑩ approval/done 两臂句子主人＝agentEventLines（error 臂改口钉归 aiPanelPolish ①——一钉一主）', () => {
    expect(aiCode, '共用件 import 在场').toContain("from './agentEventLines'");
    expect(aiCode, 'approval 臂吃共用件（⛔ 内联抄句）').toContain('text: approvalPointerLine(e)');
    expect(aiCode, 'done 臂吃共用件（判据同搬家）').toContain('const line = doneFailureLine(e)');
    expect(aiCode, 'AIPanel 不再内联指路句（两脸一份真源）').not.toContain('等待审批：{title}');
  });
});
