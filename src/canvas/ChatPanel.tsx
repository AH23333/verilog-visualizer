import { useEffect, useRef, useState } from 'react';
import { getAgentHost, type AgentEvent } from '../lib/host/agentHost';
import { bridgeStatus, type AgentReadout } from '../lib/host/desktop';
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
 */
export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Msg[]>([]);
  const [stream, setStream] = useState('');
  const [agent, setAgent] = useState<AgentReadout | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, stream]);

  // 起手问一次，切换后再问一次（⛔ 轮询：`status` 每读必进账 §9.5，与角标同一口径）
  useEffect(() => { void refreshAgent(); }, []);
  async function refreshAgent(): Promise<void> {
    try { setAgent((await bridgeStatus()).agent ?? null); } catch { setAgent(null); }
  }

  /** 抬头与每行前缀用那颗真值；读不到（老宿主/没那段读数）时说"不知道"，⛔ 退回写"AI"。 */
  const speaker = agent ? (agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('未知后端');

  async function switchBackend(id: string): Promise<void> {
    try {
      await (await getAgentHost()).configure(id as 'mock' | 'aider' | 'claude', {});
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
    try {
      const host = await getAgentHost();
      await host.run(text, {
        onEvent: (e: AgentEvent) => {
          if (e.type === 'text') { buf += e.text || ''; setStream(buf); }
          else if (e.type === 'shell') {
            setLog((l) => [...l, { role: 'agent', text: `$ ${e.command}\n${e.stdout || ''}${e.stderr || ''}` }]);
            setStream(''); buf = '';
          } else if (e.type === 'file_edit') {
            setLog((l) => [...l, { role: 'agent', text: `✎ ${t('编辑文件 {path}', { path: e.path || '' })}` }]);
            setStream(''); buf = '';
          } else if (e.type === 'error') {
            setLog((l) => [...l, { role: 'agent', text: `⚠ ${e.message}` }]);
            setStream(''); buf = '';
          }
        },
      });
      if (buf) { setLog((l) => [...l, { role: 'agent', text: buf }]); setStream(''); }
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${(err as Error).message}` }]);
    } finally {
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
      </div>
    </div>
  );
}
