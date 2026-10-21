import { useEffect, useRef, useState } from 'react';
import { getAgentHost, type AgentEvent } from '../lib/host/agentHost';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）；差闸 v4 盯上屏直出

interface Msg { role: 'user' | 'agent'; text: string; }

/**
 * 最小 agent 对话面板：发 prompt → 经 getAgentHost().run 把请求送宿主后端 spawn 的 agent，
 * 流式 AgentEvent 实时渲染。后端（Extension Host / 未来 Rust）负责真正跑 agent 与落盘。
 */
export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Msg[]>([]);
  const [stream, setStream] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, stream]);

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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        <span style={{ fontWeight: 600, fontSize: 13 }}>{t('AI 助手')}</span>
        <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <div ref={scrollRef} style={{ flex: 1, overflow: 'auto', padding: 10, fontSize: 13, lineHeight: 1.5 }}>
        {log.map((m, i) => (
          <div key={i} style={{ marginBottom: 8, whiteSpace: 'pre-wrap' }}>
            <b style={{ color: m.role === 'user' ? 'var(--vscode-textLink-foreground, #4af)' : 'var(--vscode-charts-green, #6c6)' }}>
              {m.role === 'user' ? `${t('你')}:` : 'AI:'}
            </b>{' '}
            {m.text}
          </div>
        ))}
        {stream && <div style={{ whiteSpace: 'pre-wrap', opacity: 0.85 }}><b style={{ color: 'var(--vscode-charts-green, #6c6)' }}>AI:</b> {stream}</div>}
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
