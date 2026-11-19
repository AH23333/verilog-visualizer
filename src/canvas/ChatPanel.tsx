import { useEffect, useRef, useState } from 'react';
import { getAgentHost, type AgentBackend, type AgentEvent } from '../lib/host/agentHost';
import { bridgeStatus, desktopAgentAbort, type AgentReadout } from '../lib/host/desktop';
import { errorLine, approvalPointerLine, doneFailureLine } from '../app/agentEventLines';   // F22：两脸共用翻译件（句子/i18n 键一份主人）
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）；差闸 v4 盯上屏直出

interface Msg { role: 'user' | 'agent'; text: string; }

/**
 * agent 对话面板：发 prompt → 经 getAgentHost().run 把请求送宿主后端 spawn 的 agent，
 * 流式 AgentEvent 实时渲染。后端（Extension Host / Rust）负责真正跑 agent 与落盘。
 *
 * R200／#115：抬头与每一行的名字改吃**宿主真值**（`status.agent`）。此前这里恒定写"AI 助手"、
 * 每行前缀逐字写 `AI:`，而 `AgentHost.configure` 在 `src/**` 零调用点＝两壳只能跑 mock 罐头——
 * 屏幕上那句话是假的。顺带把"选哪颗后端"这颗入口放进面板（名册与可用性＝`shared/agentBackends.json` 那份主人，
 * 跑不动的选项⛔ 藏起来而是摆出来并说得出为什么：他那条"⛔ 让用户去装/去重启"的规矩＝程序自己说清楚）。
 *
 * R513（15 号档甲 F21/F22·休眠脸族）：
 *  · F21 run 可停＋卸载即停：每轮 AbortController 进 host.run 第 4 参（停止/卸载当场摘订阅＋resolve，
 *    ⛔ 悬挂到轮终）；停止钮真杀尽 desktopAgentAbort（诚实三态＋诊断——AIPanel 同款；claude/aider/mock
 *    臂无杀通道＝只停显示，同一在册局限）；卸载（关浮球）＝停轮——本面板无线程持久化（重开即白纸），
 *    关门放跑＝这轮输出永久无头（F1 同款病）。停了不是失败了：⏹ 已停止行（AIPanel 徽章同句同键）。
 *  · F22 事件面对表落后（休眠 rot）：configure cast 用 AgentBackend 真型（旧字面量缺 'opencode'）；
 *    tool_use/approval/done 三分支补齐（句子主人＝agentEventLines 两脸共用件——⛔ 再抄一遍）；
 *    顺刀：流内增量在工具边界丢字（旧形 `buf = ''` 直接蒸发——agent 先说一段再调工具，那段话没了）。
 */
export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Msg[]>([]);
  const [stream, setStream] = useState('');
  const [agent, setAgent] = useState<AgentReadout | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const runCtlRef = useRef<AbortController | null>(null);   // F21：在飞轮的停止柄

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, stream]);

  // 起手问一次，切换后再问一次（⛔ 轮询：`status` 每读必进账 §9.5，与角标同一口径）
  useEffect(() => { void refreshAgent(); }, []);
  async function refreshAgent(): Promise<void> {
    try { setAgent((await bridgeStatus()).agent ?? null); } catch { setAgent(null); }
  }

  // F21：卸载（关浮球）即停轮——订阅当场摘（⛔ 闭包滞留到轮终；F10 悬挂则滞留到关窗）＋真杀尽
  // desktopAgentAbort。本面板无线程持久化（重开即白纸），关门放跑＝这轮输出永久无头（F1 同款病）。
  useEffect(() => () => { void stopRun(); }, []);

  /** 抬头与每行前缀用那颗真值；读不到（老宿主/没那段读数）时说"不知道"，⛔ 退回写"AI"。 */
  const speaker = agent ? (agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('未知后端');

  /** F21：停止＝先摘订阅（abort——那拍起迟发事件不再进流），再等真杀回执（desktopAgentAbort
   * 诚实三态：killed/no-channel/timeout——「回执非真杀」诊断照 AIPanel 同句；2s 帽⛔ 挂住收尾）。 */
  async function stopRun(): Promise<void> {
    const ctl = runCtlRef.current;
    if (!ctl || ctl.signal.aborted) return;
    ctl.abort();
    const outcome: 'killed' | 'no-channel' | 'timeout' = await Promise.race([
      desktopAgentAbort().then((v) => (v ? 'killed' as const : 'no-channel' as const)),
      new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    if (outcome !== 'killed') console.debug('[ai] agent_oc_abort 回执非真杀：', outcome);
  }

  async function switchBackend(id: string): Promise<void> {
    try {
      // F22：cast 用 AgentBackend 真型——旧字面量 'mock'|'aider'|'claude' 缺 'opencode'（名册有、类型没有＝说谎的窄化）。
      await (await getAgentHost()).configure(id as AgentBackend, {});
      await refreshAgent();
      setLog((l) => [...l, { role: 'agent', text: t('已切到 {name}（本窗口内有效）', { name: agent?.rows.find((r) => r.id === id)?.label ?? id }) }]);
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${t('换后端失败：{msg}', { msg: (err as Error).message })}` }]);
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setLog((l) => [...l, { role: 'user', text }]);
    setBusy(true);
    let buf = '';
    /** 流内增量落账（F22 顺刀：旧形工具边界 `buf = ''` 直接丢字——agent 先说一段再调工具，那段话蒸发；
     *  AIPanel 的 parts 全保留，行面没理由丢）。 */
    const flush = (): void => {
      if (buf) { setLog((l) => [...l, { role: 'agent', text: buf }]); buf = ''; }
      setStream('');
    };
    const ctl = new AbortController();
    runCtlRef.current = ctl;
    try {
      const host = await getAgentHost();
      await host.run(text, {
        onEvent: (e: AgentEvent) => {
          // F22：七型对表 AIPanel 的 applyAgentEvent（句子主人＝agentEventLines 共用件）；rewound
          // 消费归检查点坞 ⛔ run 流（AgentEvent 契约注）；未知 type 静默落过（两脸同款口径——认不出的⛔ 编内容）。
          if (e.type === 'text') { buf += e.text || ''; setStream(buf); }
          else if (e.type === 'tool_use') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: `⚙ ${t('调用工具 {tool}…', { tool: e.tool ?? 'tool' })}` }]);
          } else if (e.type === 'shell') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: `$ ${e.command}\n${e.stdout || ''}${e.stderr || ''}` }]);
          } else if (e.type === 'file_edit') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: `✎ ${t('编辑文件 {path}', { path: e.path || '' })}` }]);
          } else if (e.type === 'error') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: errorLine(e) }]);
          } else if (e.type === 'approval') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: approvalPointerLine(e) }]);
          } else if (e.type === 'done') {
            flush();
            const line = doneFailureLine(e);
            if (line) setLog((l) => [...l, { role: 'agent', text: line }]);
          }
        },
      }, undefined, ctl.signal);   // F21：abortSignal 进场——停止/卸载当场摘订阅＋resolve（⛔ 悬挂到轮终）
      if (buf) { setLog((l) => [...l, { role: 'agent', text: buf }]); setStream(''); }
      if (ctl.signal.aborted) setLog((l) => [...l, { role: 'agent', text: `⏹ ${t('已停止')}` }]);   // F21：停了不是失败了（AIPanel ⏹ 徽章同句同键）
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${(err as Error).message}` }]);
    } finally {
      runCtlRef.current = null;
      setBusy(false);
      setStream('');
    }
  }

  return (
    <div
      style={{
        position: 'absolute', right: 8, top: 56, bottom: 8, width: 360, zIndex: 50,
        display: 'flex', flexDirection: 'column',
        background: 'var(--vscode-editor-background, #1e1e1e)',
        color: 'var(--vscode-editor-foreground, #ddd)',
        border: '1px solid var(--vscode-panel-border, #333)',
        borderRadius: 8, overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        {/* R200／#115：抬头念的是真在答的那颗，⛔ 恒定写"AI 助手"（名册里那颗 label 是数据，⛔ 再 t() 一遍） */}
        <span style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap' }}>{t('助手')} · {speaker}</span>
        <select
          aria-label={t('换后端')}
          value={agent?.backend ?? ''}
          disabled={!agent || busy}
          onChange={(e) => void switchBackend(e.target.value)}
          style={{ flex: 1, minWidth: 0, fontSize: 12, background: 'var(--vscode-input-background, #3c3c3c)', color: 'var(--vscode-input-foreground, #ddd)', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 4 }}
        >
          {!agent && <option value="">{t('在读…')}</option>}
          {(agent?.rows ?? []).map((r) => (
            <option key={r.id} value={r.id} disabled={!r.available} title={r.available ? r.why : `${r.why}｜${t('本机没找到 {bin}（或设 {env}）', { bin: r.bin, env: r.envKey })}`}>
              {r.label}{r.available ? '' : ` · ${t('本机没找到')}`}
            </option>
          ))}
        </select>
        <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <div ref={scrollRef} style={{ flex: 1, overflow: 'auto', padding: 10, fontSize: 13, lineHeight: 1.5 }}>
        {log.map((m, i) => (
          <div key={i} style={{ marginBottom: 8, whiteSpace: 'pre-wrap' }}>
            <b style={{ color: m.role === 'user' ? 'var(--vscode-textLink-foreground, #4af)' : 'var(--vscode-charts-green, #6c6)' }}>
              {m.role === 'user' ? `${t('你')}:` : `${speaker}:`}
            </b>{' '}
            {m.text}
          </div>
        ))}
        {stream && <div style={{ whiteSpace: 'pre-wrap', opacity: 0.85 }}><b style={{ color: 'var(--vscode-charts-green, #6c6)' }}>{speaker}:</b> {stream}</div>}
      </div>
      <div style={{ display: 'flex', padding: 8, gap: 8, borderTop: '1px solid var(--vscode-panel-border, #333)' }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void send(); }}
          placeholder={busy ? t('运行中…') : t('问点什么，或让它改代码…')}
          disabled={busy}
          style={{
            flex: 1, padding: '4px 8px', fontSize: 13,
            background: 'var(--vscode-input-background, #3c3c3c)',
            color: 'var(--vscode-input-foreground, #ddd)',
            border: '1px solid var(--vscode-input-border, #555)', borderRadius: 4,
          }}
        />
        <button onClick={() => void send()} disabled={busy} style={{ padding: '4px 12px', border: 'none', borderRadius: 4, cursor: 'pointer', background: 'var(--vscode-button-background, #0e639c)', color: 'var(--vscode-button-foreground, #fff)' }}>
          {t('发送')}
        </button>
        {/* F21：停止钮——run 从此可停（真杀尽 desktopAgentAbort 三态；AIPanel 停止钮同款局限在册：claude/aider/mock 臂只停显示）。 */}
        {busy && (
          <button
            onClick={() => void stopRun()}
            title={t('停止')}
            style={{ padding: '4px 12px', border: 'none', borderRadius: 4, cursor: 'pointer', background: 'var(--vscode-button-secondary-background, #3a3d41)', color: 'var(--vscode-button-foreground, #fff)' }}
          >
            ⏹ {t('停止')}
          </button>
        )}
      </div>
    </div>
  );
}
