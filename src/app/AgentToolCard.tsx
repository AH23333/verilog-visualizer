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
  via?: string;
  incomplete?: boolean;
}

export interface AgentToolCardProps {
  toolName: string;
  args?: unknown;
  result?: unknown;
  isPreliminary?: boolean;
  isError?: boolean;
  isAwaitingApproval?: boolean;
  /** 逐块审阅面（由调用方决定内容与配对；本卡只负责**摆在卡面**——见下面那条 placement 纪律）。 */
  diffReview?: ReactNode;
  onOpenSource?: (path: string) => void;
  /** R585：落点路径的第二真源——门面写（MCP 那三颗）的卡面 `args.path`/`result.path` 都不在场，
   *  路径住在认领到的审阅面里；由 AIPanel 那颗 wrapper 递进来（⛔ 在这张卡里再猜一颗路径）。 */
  openSourcePath?: string;
}

const EXPAND_RENDER_CAP = 200000;
const controlStyle: CSSProperties = {
  flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '0 7px', minHeight: 24,
  fontSize: 11, fontFamily: 'inherit', background: 'transparent', color: 'var(--ide-chrome-fg)',
  border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer',
};

function stringField(value: unknown, key: string): string {
  if (!value || typeof value !== 'object') return '';
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' ? field : '';
}

export function toolLabel(toolName: string): string {
  if (toolName === 'shell' || toolName === 'bash' || toolName === 'sys.exec') return t('执行命令');
  if (toolName === 'file_edit' || toolName === 'edit' || toolName === 'write') return t('编辑文件');
  if (toolName === 'write_file' || toolName === 'fs.writeTextFile') return t('写入文件');
  if (toolName === 'fs.appendTextFile') return t('追加内容');
  if (toolName === 'read' || toolName === 'read_file') return t('读取文件');
  if (toolName === 'fs.createFile') return t('新建文件');
  if (toolName === 'fs.createFolder') return t('新建文件夹');
  if (toolName === 'fs.delete') return t('删除');
  if (toolName === 'fs.rename' || toolName === 'fs.move') return t('移动或重命名');
  if (toolName === 'verilog-visualizer_tools_list' || toolName === 'tools_list') return t('查看可用工具');
  if (toolName === 'verilog-visualizer_tools_call' || toolName === 'tools_call') return t('调用工具');
  // R579（真窗实锤）：opencode 把「模型点了颗不存在的工具」那颗叫 `invalid`——那是上游的字段名，
  // 直接上屏＝黑话（用户看见一张写着 invalid 的卡，不知道谁 invalid 了什么）。
  if (toolName === 'invalid') return t('调用了不存在的工具');
  return toolName;
}

function facadeToolCallDisplay(toolName: string, rawSummary: string): { label: string; summary: string; toolName: string } | null {
  if (!/(^|_)tools_call$/.test(toolName)) return null;
  const arrow = rawSummary.indexOf('→');
  const inner = (arrow < 0 ? rawSummary : rawSummary.slice(0, arrow)).trim();
  if (!/^[A-Za-z0-9_.:/-]+$/.test(inner)) return null;
  return { label: toolLabel(inner), summary: arrow < 0 ? '' : rawSummary.slice(arrow + 1).trim(), toolName: inner };
}

function openedCompileCanvas(toolName: string, result: unknown): boolean {
  if (toolName === 'compile.compileAndShow') return true;
  if (!result || typeof result !== 'object') return false;
  const receipt = result as { via?: unknown; stdout?: unknown };
  if (receipt.via === 'path') return true;
  if (typeof receipt.stdout !== 'string' || !receipt.stdout) return false;
  try {
    return (JSON.parse(receipt.stdout) as { via?: unknown } | null)?.via === 'path';
  } catch {
    return false;
  }
}

function resultDetail(result: unknown, isEdit: boolean): string {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return '';
  if (isEdit) return stringField(result, 'content') || stringField(result, 'why');
  return [stringField(result, 'stdout'), stringField(result, 'stderr')].filter(Boolean).join('\n')
    || stringField(result, 'why')
    || stringField(result, 'content');
}

export function AgentToolCard({
  toolName, args, result, isPreliminary, isError, isAwaitingApproval, diffReview, onOpenSource, openSourcePath,
}: AgentToolCardProps) {
  const [expanded, setExpanded] = useState(false);
  const detailId = `agent-tool-${useId().replace(/:/g, '')}`;
  // sidecar 仍负责把 MCP 门面调用概括成「内层真名 → 关键实参」；卡面只在折叠标题消费这层展示，
  // 原始门面名继续由 data-workbench-ai-tool 保留，展开区也仍读原始 command。
  const command = stringField(args, 'command');
  // R585：落点路径＝卡面那颗，缺席时吃调用方递进来的审阅面路径（门面写＝stdout 里那颗 uri 的根相对形）。
  const path = stringField(args, 'path') || stringField(result, 'path') || openSourcePath || '';
  const detail = resultDetail(result, toolName === 'file_edit');
  const pending = isPreliminary === true || result === undefined;
  const awaitingApproval = isAwaitingApproval === true;
  const exitCode = result && typeof result === 'object' ? (result as { exitCode?: unknown }).exitCode : undefined;
  const failed = isError === true || (typeof exitCode === 'number' && exitCode !== 0);
  const incomplete = result && typeof result === 'object'
    ? (result as { incomplete?: unknown }).incomplete === true
    : false;
  const state = awaitingApproval ? 'waiting-approval' : pending ? 'running' : failed ? 'error' : incomplete ? 'incomplete' : 'done';
  const compileOpened = openedCompileCanvas(toolName, result);
  const isEdit = toolName === 'file_edit';
  // MCP 工具的 command 往往就是工具名本身，会与左侧标签重复成「name name」；同名时只留标签那一份。
  const rawSummary = command || path || (detail ? t('{n} 字输出', { n: detail.length }) : '');
  const facadeDisplay = facadeToolCallDisplay(toolName, rawSummary);
  // R667ce：门面卡的图标与退出码必须跟着「内层真颗」走——`…_tools_call` 里包着 fs.writeTextFile
  // 时标题已是「写入文件」，图标却按门面名挂扳手；包着 sys.exec 时也拿不到终端图标与退出码。
  const displayToolName = facadeDisplay?.toolName ?? toolName;
  // R667cd：c95 已把 write_file／fs.* 念成「写入文件」等人话，但图标判据仍只认 file_edit——
  // 写文件卡挂着扳手图标，和「执行命令」的终端图标不是同一族。文件族统一走文件图标；
  // isEdit 仍只留给真正的 diff 编辑语义，⛔ 连带改 resultDetail 的取值口径。
  const isFileTool = isEdit
    || displayToolName === 'edit' || displayToolName === 'write'
    || displayToolName === 'write_file' || displayToolName === 'fs.writeTextFile' || displayToolName === 'fs.appendTextFile'
    || displayToolName === 'fs.createFile' || displayToolName === 'fs.createFolder' || displayToolName === 'fs.delete'
    || displayToolName === 'fs.rename' || displayToolName === 'fs.move'
    || displayToolName === 'read' || displayToolName === 'read_file';
  // R579（真窗实锤）：`退出码` 是进程概念，而事件面上那颗 0/1 是翻译层的**成败标志**——MCP 那颗
  // （`…_tools_call`／`…_tools_list`）与编辑颗根本不是进程，卡面却念「已完成 退出码 0」，
  // 用户会以为面板里跑过一条命令。只有 shell 族那两颗念码，其余颗由状态 chip 说结果。
  const isShell = displayToolName === 'shell' || displayToolName === 'bash' || displayToolName === 'sys.exec';
  const icon = isFileTool ? 'codicon-file-code' : isShell ? 'codicon-terminal' : 'codicon-tools';
  const label = facadeDisplay?.label ?? toolLabel(toolName);
  const summary = facadeDisplay?.summary ?? (rawSummary === toolName || rawSummary === label ? '' : rawSummary);
  // R667bv：折叠行已经是人话标签时，展开区不能再把同一个内部 id 念一遍；没有输出/路径/差异可看时
  // 也不该挂「展开全文」——点开只有一行原始命令＝假 affordance。命令本身是内部工具名（tools_list）
  // 时，只把它留给 data 属性与日志，不进出屏正文。
  const visibleCommand = command && command !== toolName ? command : '';
  const canExpand = Boolean(detail || diffReview || path || visibleCommand);
  const overCap = expanded && detail.length > EXPAND_RENDER_CAP;
  const shown = overCap
    ? detail.slice(0, EXPAND_RENDER_CAP) + `\n${t('──内容超过 200KB：全文 {n} 字，以下只显示前 {m} 字（防止卡顿）。', { n: detail.length, m: EXPAND_RENDER_CAP })}`
    : detail;
  return (
    <div
      data-workbench-ai-tool={toolName}
      data-workbench-ai-tool-state={state}
      style={{ border: `1px solid ${awaitingApproval ? 'var(--vscode-editorWarning-foreground, #cca700)' : 'var(--ide-border-strong)'}`, borderRadius: 6, margin: '4px 0', fontSize: 12, overflow: 'hidden', background: 'var(--ide-input)' }}
    >
      <button
        type="button"
        data-workbench-ai-expand
        // R667cf：c96 只摘了 aria-expanded，行仍是一颗可 Tab 的 <button>——没有输出/路径/命令时
        // 键盘用户会停在一颗按了没反应的「按钮」上。无内容＝presentation＋移出 Tab 序，保留行文本。
        role={canExpand ? undefined : 'presentation'}
        tabIndex={canExpand ? undefined : -1}
        aria-expanded={canExpand ? expanded : undefined}
        aria-controls={expanded ? detailId : undefined}
        onClick={() => { if (canExpand) setExpanded((value) => !value); }}
        style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', textAlign: 'left', color: 'var(--ide-editor-fg)', background: 'var(--ide-list-hover)', border: 0, font: 'inherit', cursor: canExpand ? 'pointer' : 'default' }}
      >
        <span className={`codicon ${icon}`} style={{ fontSize: 13, flex: 'none' }} aria-hidden="true" />
        {/* R579 真窗实测（320 宽面板）：工具名长（`verilog-visualizer_tools_call`）时这颗 flex:none
            把整行顶到 302px 而卡面 overflow:hidden——右端「展开全文」被裁掉 14px，用户看不出这卡能展开。
            修＝标签自己可缩（省略号收尾＋title 兜全文），把行宽优先让给右端的状态与展开 affordance。 */}
        <span style={{ flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }} title={label}>{label}</span>
        <span style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: "Consolas, 'Cascadia Mono', monospace", color: 'var(--ide-chrome-muted)' }} title={summary}>
          {summary}
        </span>
        <span role="status" style={{ flex: 'none', color: awaitingApproval ? 'var(--vv-fg-ai-approval)' : failed ? 'var(--ide-error)' : 'var(--ide-chrome-muted)', fontSize: 11 }}>
          {awaitingApproval ? t('待审批') : pending ? t('运行中…') : failed ? t('失败') : incomplete ? t('未完成') : compileOpened ? t('已打开编译画布') : isEdit ? t('已修改') : t('已完成')}
        </span>
        {isShell && typeof exitCode === 'number' && <span style={{ flex: 'none', color: 'var(--ide-chrome-muted)', fontSize: 11 }}>{t('退出码 {n}', { n: exitCode })}</span>}
        {canExpand && <span className={`codicon ${expanded ? 'codicon-chevron-up' : 'codicon-chevron-down'}`} style={{ fontSize: 12, flex: 'none' }} aria-hidden="true" />}
        {canExpand && <span style={{ flex: 'none', fontSize: 11 }}>{expanded ? t('收起全文') : t('展开全文')}</span>}
      </button>
      {/* R585（真窗实锤）：逐块审阅面**摆在卡面**——它原先住在 `expanded` 那块里＝用户必须先点
          「展开全文」（那动作的语义是读原始输出）才看得见「丢弃这块」，等于把裁决面埋进日志面。
          file_edit 那颗同样受益（此前它也在里面＝老账 量到「审阅面 0 次上屏」的第二个真因）。
          ⛔ 挪回详情区：详情区整块是「输出正文」语义（`data-workbench-ai-tool-detail` 有钉）。 */}
      {diffReview}
      {expanded && (
        <div id={detailId} data-workbench-ai-tool-detail style={{ borderTop: '1px solid var(--ide-border)' }}>
          {(visibleCommand || path) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 auto', minWidth: 0, fontFamily: "Consolas, 'Cascadia Mono', monospace", whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {visibleCommand ? `$ ${visibleCommand}` : path}
              </span>
              {path && onOpenSource && (
                <button type="button" data-workbench-ai-open-src onClick={() => onOpenSource(path)} title={t('在源码格打开')} style={controlStyle}>
                  <span className="codicon codicon-go-to-file" style={{ fontSize: 12 }} aria-hidden="true" />
                  {t('在源码格打开')}
                </button>
              )}
            </div>
          )}
          {shown && (
            <pre data-workbench-ai-output role="region" aria-label={t('输出')} tabIndex={0} style={{ margin: 0, padding: '5px 8px', maxHeight: 360, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: "Consolas, 'Cascadia Mono', monospace", fontSize: 11.5 }}>
              {shown}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
