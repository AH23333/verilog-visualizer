import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { t } from '../i18n';

export interface AgentToolResult {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  content?: string;
  path?: string;
  why?: string;
  old?: string;
}

export interface AgentToolCardProps {
  toolName: string;
  args?: unknown;
  result?: unknown;
  isPreliminary?: boolean;
  isError?: boolean;
  diffReview?: ReactNode;
  onOpenSource?: (path: string) => void;
}

const EXPAND_RENDER_CAP = 200000;
const controlStyle: CSSProperties = {
  flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 7px',
  fontSize: 11, fontFamily: 'inherit', background: 'transparent', color: 'var(--ide-chrome-fg)',
  border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer',
};

function stringField(value: unknown, key: string): string {
  if (!value || typeof value !== 'object') return '';
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' ? field : '';
}

function toolLabel(toolName: string): string {
  if (toolName === 'shell' || toolName === 'bash') return t('执行命令');
  if (toolName === 'file_edit' || toolName === 'edit' || toolName === 'write') return t('编辑文件');
  if (toolName === 'read' || toolName === 'read_file') return t('读取文件');
  return toolName;
}

function resultDetail(result: unknown, isEdit: boolean): string {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return '';
  if (isEdit) return stringField(result, 'content');
  return [stringField(result, 'stdout'), stringField(result, 'stderr')].filter(Boolean).join('\n')
    || stringField(result, 'why')
    || stringField(result, 'content');
}

export function AgentToolCard({
  toolName, args, result, isPreliminary, isError, diffReview, onOpenSource,
}: AgentToolCardProps) {
  const [expanded, setExpanded] = useState(false);
  const detailId = `agent-tool-${useId().replace(/:/g, '')}`;
  const command = stringField(args, 'command');
  const path = stringField(args, 'path') || stringField(result, 'path');
  const detail = resultDetail(result, toolName === 'file_edit');
  const pending = isPreliminary === true || result === undefined;
  const exitCode = result && typeof result === 'object' ? (result as { exitCode?: unknown }).exitCode : undefined;
  const failed = isError === true || (typeof exitCode === 'number' && exitCode !== 0);
  const isEdit = toolName === 'file_edit';
  const icon = isEdit ? 'codicon-file-code' : toolName === 'shell' || toolName === 'bash' ? 'codicon-terminal' : 'codicon-tools';
  const label = toolLabel(toolName);
  // MCP 工具的 command 往往就是工具名本身，会与左侧标签重复成「name name」；同名时只留标签那一份。
  const rawSummary = command || path || (detail ? t('{n} 字输出', { n: detail.length }) : '');
  const summary = rawSummary === label ? '' : rawSummary;
  const overCap = expanded && detail.length > EXPAND_RENDER_CAP;
  const shown = overCap
    ? detail.slice(0, EXPAND_RENDER_CAP) + `\n${t('──超 200KB 渲染帽：全文 {n} 字，以下只渲染到 {m} 字（防窄栏卡死）。', { n: detail.length, m: EXPAND_RENDER_CAP })}`
    : detail;
  return (
    <div
      data-workbench-ai-tool={toolName}
      data-workbench-ai-tool-state={pending ? 'running' : failed ? 'error' : 'done'}
      style={{ border: '1px solid var(--ide-border-strong)', borderRadius: 6, margin: '4px 0', fontSize: 12, overflow: 'hidden', background: 'var(--ide-input)' }}
    >
      <button
        type="button"
        data-workbench-ai-expand
        aria-expanded={expanded}
        aria-controls={detailId}
        onClick={() => setExpanded((value) => !value)}
        style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', textAlign: 'left', color: 'var(--ide-editor-fg)', background: 'var(--ide-list-hover)', border: 0, font: 'inherit', cursor: 'pointer' }}
      >
        <span className={`codicon ${icon}`} style={{ fontSize: 13, flex: 'none' }} />
        <span style={{ flex: 'none', fontWeight: 600 }}>{label}</span>
        <span style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: "Consolas, 'Cascadia Mono', monospace", color: 'var(--ide-chrome-muted)' }} title={summary}>
          {summary}
        </span>
        <span role="status" style={{ flex: 'none', color: failed ? 'var(--ide-error)' : 'var(--ide-chrome-muted)', fontSize: 11 }}>
          {pending ? t('运行中…') : failed ? t('失败') : isEdit ? t('已修改') : t('已完成')}
        </span>
        {typeof exitCode === 'number' && <span style={{ flex: 'none', color: 'var(--ide-chrome-muted)', fontSize: 11 }}>{t('退出码 {n}', { n: exitCode })}</span>}
        <span className={`codicon ${expanded ? 'codicon-chevron-up' : 'codicon-chevron-down'}`} style={{ fontSize: 12, flex: 'none' }} />
        <span style={{ flex: 'none', fontSize: 11 }}>{expanded ? t('收起全文') : t('展开全文')}</span>
      </button>
      {expanded && (
        <div id={detailId} data-workbench-ai-tool-detail style={{ borderTop: '1px solid var(--ide-border)' }}>
          {(command || path) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 auto', minWidth: 0, fontFamily: "Consolas, 'Cascadia Mono', monospace", whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {command ? `$ ${command}` : path}
              </span>
              {isEdit && path && onOpenSource && (
                <button type="button" data-workbench-ai-open-src onClick={() => onOpenSource(path)} title={t('在源码格打开')} style={controlStyle}>
                  <span className="codicon codicon-go-to-file" style={{ fontSize: 12 }} />
                  {t('在源码格打开')}
                </button>
              )}
            </div>
          )}
          {shown && (
            <pre data-workbench-ai-output style={{ margin: 0, padding: '5px 8px', maxHeight: 360, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: "Consolas, 'Cascadia Mono', monospace", fontSize: 11.5 }}>
              {shown}
            </pre>
          )}
          {diffReview}
        </div>
      )}
    </div>
  );
}
