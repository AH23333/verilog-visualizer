/**
 * R500 闸（wb34§4 两颗）：AI 面板打磨——
 *  ① 错误行与后续正文粘连：error 臂的 ⚠ 文本无尾换行（approval 臂 :148 有——同款补齐）；
 *  ② 陈旧错误横幅不自清：modelErr 只在 applyModel 起点清——用户改草稿后旧判词还挂着；
 *     改草稿即撤（下次失配重亮——判词跟的是「试过的那颗值」）。
 * 源码锚（wb36/34 档既有锚法）。
 * R514（15 号档甲·F23 性能）：markdown components/containerProps 提模块级恒定身份——
 *  旧形 MarkdownText() JSX 内联字面量：每拍 render 新对象/新箭头＝memo(ReactMarkdown) 浅比
 *  逐键必失败＝整棵 markdown 子树每拍重挂（流式每 token 一拍全量重渲染）。修＝
 *  memoizeMarkdownComponents（包内现成件）模块级一次造＋按块 memo。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R500：AI 面板两颗打磨（错误行尾换行／modelErr 改草稿即清）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);
  it('① error 臂 ⚠ 文本带尾换行——后续正文另起一行（approval 臂同款；⛔ 错误行粘连）', () => {
    // R513（F22·15 号档甲）：句子主人搬进 agentEventLines（两脸共用件）——臂里只拼尾换行。
    // 旧钉（内联 `⚠ ${e.message ?? 'agent error'}`）随刀退役：语义没变，句子搬家了。
    expect(aiCode).toContain('text: `${errorLine(e)}\\n`');
  });
  it('② 改模型草稿即撤陈旧判词（modelErr 清进 onChange——⛔ 只在 applyModel 起点清）', () => {
    expect(aiCode).toContain('onChange={(e) => { if (!agent) return; setModelDraft(e.target.value); setModelErr(\'\'); }}');
  });
});

describe('模型错误横幅：成功换模型才撤旧判词', () => {
  const aiCode = stripComments(read('src/app/AIPanel.tsx'));
  it('composer 换模型在 configure 成功后、refresh 前清 modelErr；失败臂不许清', () => {
    expect(aiCode, 'panel 未接回 setModelErr').toMatch(/const \{[^}]*\bsetModelErr\b[^}]*\} = agentState;/);
    const at = aiCode.indexOf('const changeModel = useCallback');
    const end = aiCode.indexOf('const changePermission = useCallback', at);
    expect(at, 'changeModel 在册').toBeGreaterThan(-1);
    expect(end, 'changePermission 边界在册').toBeGreaterThan(at);
    const block = aiCode.slice(at, end);
    const catchAt = block.indexOf('} catch');
    expect(catchAt, '失败臂在册').toBeGreaterThan(-1);
    const success = block.slice(0, catchAt);
    const clearAt = success.indexOf("setModelErr('');");
    expect(clearAt, '成功臂未撤旧模型判词').toBeGreaterThan(-1);
    expect(clearAt, 'configure 未落定就清＝假成功').toBeGreaterThan(success.indexOf('configure('));
    expect(clearAt, '清判词应发生在刷新状态前').toBeLessThan(success.indexOf('await refresh();'));
    expect(block.slice(catchAt), '失败臂清判词＝吞错').not.toContain("setModelErr('');");
  });
});

describe('R514·F23：markdown 渲染恒定身份（components/containerProps 提模块级）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);
  it('包内现成件接上：memoizeMarkdownComponents 导入＋模块级调用一次', () => {
    expect(aiCode).toContain("import { MarkdownTextPrimitive, memoizeMarkdownComponents } from '@assistant-ui/react-markdown';");
    expect(aiCode.match(/memoizeMarkdownComponents\(\{/g)?.length).toBe(1);
    expect(aiCode).toContain('const markdownComponents = memoizeMarkdownComponents({');
  });
  it('MarkdownText 用模块级恒定身份（⛔ JSX 内联字面量——每拍新对象＝浅比必失败＝整棵子树重挂）', () => {
    expect(aiCode).toContain('containerProps={markdownContainerProps}');
    expect(aiCode).toContain('components={markdownComponents}');
    expect(aiCode).toContain('const markdownContainerProps: { style: React.CSSProperties } = { style: { fontSize: 12.5');
    // 内联形退役：MarkdownText 的 components 不再是 JSX 里现造的对象字面量
    expect(aiCode).not.toMatch(/components=\{\{\s*h1:/);
  });
  it('GFM 表格：remark-gfm 接进 MarkdownTextPrimitive（缺它时表格落成普通段落）', () => {
    expect(aiCode).toContain("import remarkGfm from 'remark-gfm';");
    expect(aiCode).toContain('const markdownRemarkPlugins = [remarkGfm];');
    expect(aiCode).toContain('remarkPlugins={markdownRemarkPlugins}');
  });
});

describe('消息复制与引用：公开 primitive＋稳定锚', () => {
  const aiCode = stripComments(read('src/app/AIPanel.tsx'));
  it('用户与助手消息都挂同一组紧凑操作，复制走 assistant-ui 原生实现', () => {
    expect(aiCode.match(/<MessageActions \/>/g)?.length).toBe(2);
    expect(aiCode).toContain('<ActionBarPrimitive.Copy');
    expect(aiCode).toContain('data-workbench-ai-message-copy=""');
    expect(aiCode).toContain('data-workbench-ai-message-quote=""');
    expect(aiCode).toContain('width: 24, height: 24, padding: 0');
    expect(aiCode).not.toContain('width: 22, height: 22');
    expect(aiCode).toContain('aria-label={copyLabel}');
  });
  it('引用写入 composer 真状态；预览与移除按钮只用公开 primitive', () => {
    expect(aiCode).toContain('runtime.thread.composer.setQuote(quote)');
    expect(aiCode).toContain('<MessageQuoteContext.Provider value={setMessageQuote}>');
    expect(aiCode).toContain('setQuote?.({ text, messageId })');
    expect(aiCode).not.toContain('aui.composer.setQuote');
    expect(aiCode).toContain('<ComposerPrimitive.Quote');
    expect(aiCode).toContain('<ComposerPrimitive.QuoteText');
    expect(aiCode).toContain('<ComposerPrimitive.QuoteDismiss');
    expect(aiCode).toContain('data-workbench-ai-composer-quote=""');
    expect(aiCode).toContain('data-workbench-ai-composer-quote-dismiss=""');
    expect(aiCode).toContain('WebkitLineClamp: 3');
    expect(aiCode).toContain("aria-label={t('移除引用')}");
  });
  it('历史用户消息显示自己的上下文附件，adapter 只从最后一条用户消息读取 refs', () => {
    expect(aiCode).toContain('<MessagePrimitive.Attachments>{renderMessageContextAttachment}</MessagePrimitive.Attachments>');
    expect(aiCode).toContain('data-workbench-ai-message-attachment={ref.path}');
    expect(aiCode).toContain('const refs = lastUserAttachments(messages);');
  });
  it('后端 revert/fork 对齐前不暴露原生 Edit/Reload 假分叉', () => {
    expect(aiCode).not.toContain('ActionBarPrimitive.Edit');
    expect(aiCode).not.toContain('ActionBarPrimitive.Reload');
  });
});

describe('消息编辑与重新生成：先 fork 后截本地历史（#90）', () => {
  const aiCode = stripComments(read('src/app/AIPanel.tsx'));
  it('OpenCode 分支请求带完整身份，落定后才截枝、绑定并重跑', () => {
    expect(aiCode).toContain("desktopInvoke<string>('agent_oc_branch'");
    expect(aiCode).toContain('branchEventBelongsToRequest(e, request, \'branched\')');
    expect(aiCode).toContain('truncateAtUserOrdinal(repo, request.userOrdinal)');
    expect(aiCode).toContain('aiThreadStorage.bindOcSession(request.localThreadId, request.binding, newOcSessionId, out.repo)');
    expect(aiCode).toContain('runtime.thread.import(out.repo)');
    expect(aiCode).toContain('runtime.thread.append(appendMessage)');
    expect(aiCode).toContain('branchAppendMessage(source, request.text, out.repo.headId ?? null)');
    expect(aiCode).toContain('regenerationTarget(repo, messageId)');
  });
  it('迟到 invoke 失败不能覆盖已收到的 branched 成功回执', () => {
    expect(aiCode).toContain('request.settled = true;');
    expect(aiCode).toContain('if (request?.settled) return;');
  });
  it('用户编辑与助手重新生成有独立锚；编辑框 Enter 保存、Shift+Enter 换行、IME 不截', () => {
    expect(aiCode).toContain('data-workbench-ai-message-edit=""');
    expect(aiCode).toContain('data-workbench-ai-message-regenerate=""');
    expect(aiCode).toContain('data-workbench-ai-message-edit-editor=""');
    expect(aiCode).toContain('data-workbench-ai-message-edit-save=""');
    expect(aiCode).toContain('data-workbench-ai-message-edit-cancel=""');
    expect(aiCode).toContain("if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;");
    expect(aiCode).toContain("if (e.key === 'Enter' && !e.shiftKey)");
    expect(aiCode).toContain('if (!branchDisabled) branch.regenerate(messageId);');
  });
  it('分支、回滚、切换与未发送附件都锁住冲突操作，且明确不会回滚代码文件', () => {
    expect(aiCode).toContain('const mutationBusy = threadBusy || checkpointBusy || branchBusy;');
    expect(aiCode).toContain('blocked={branchBusy}');
    expect(aiCode).toContain("t('请先移除输入框下方尚未发送的附件，再编辑或重新生成。')");
    expect(aiCode).toContain("t('保存后会从这条消息前新建分支并重新生成；代码文件不会回滚。')");
    expect(aiCode).toContain('<MessageBranchContext.Provider value={messageBranch}>');
  });
});

/**
 * R589（B）钉：轮在途 composer 输入框不再被挤窄。
 * 真窗读数（`.tmpbuild/r589-base.log` 的 read 步／页内采样器 `arm589.js`，120ms×264 采样）：
 * textarea 宽在 31.7s 里跳 4 次 `231 → 160 → 231 → 160 → 231`——差值 71px 正是那颗由 `AuiIf`
 * **条件挂载**的「停止」（同排 gap 6 ＋钮身）从可缩的 `flex:'1 1 140px'` 输入框身上抢走的宽度。
 * 修＝输入框自己占一行（`1 1 100%` ＋容器照旧 wrap ⇒ 钮天然落第二行）＋钮行右对齐保住原脸。
 */
describe('R622：会话弹层焦点与极窄栏头', () => {
  const ai = stripComments(read('src/app/AIPanel.tsx'));
  const at = ai.indexOf('function AiThreadSwitcher');
  const end = ai.indexOf('export default function AIPanel', at);
  const switcher = ai.slice(at, end);
  it('弹层打开时把焦点交给内部首项，关闭时归还原触发器', () => {
    expect(at).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(at);
    expect(switcher).toContain('const returnFocusRef = useRef<HTMLButtonElement | null>(null);');
    expect(switcher).toContain('if (restoreFocus) returnFocusRef.current?.focus();');
    expect(switcher).toContain('returnFocusRef.current = trigger;');
    expect(switcher).toContain("if (event.key !== 'Escape' || busy) return;");
    expect(switcher).toContain('closePanel();');
    expect(switcher).toContain('autoFocus={bound}');
    expect(switcher).toContain('autoFocus={!bound}');
    expect(switcher).toContain('data-workbench-ai-thread-mutation-cancel="" autoFocus');
    expect(switcher).toContain('if (!blocked) { onSelect(meta.id); closePanel(); }');
    expect(switcher).toContain('data-workbench-ai-thread-rename-cancel="" aria-disabled={renaming || undefined} onClick={() => { if (!renaming) closePanel(); }}');
  });
  it('193px 档只收冗余栏头，不收起任何会话动作', () => {
    const css = read('src/app/ide.css');
    expect(css).toContain('container-name: vv-ai;');
    expect(css).toContain('@container vv-ai (max-width: 279px)');
    expect(css).toContain('.ide-ai-header [data-workbench-ai-header-mark=""] { display: none; }');
    expect(css).toContain('@container vv-ai (max-width: 259px)');
    expect(css).toContain('.ide-ai-header [data-workbench-ai-header-title=""] { display: none; }');
    expect(css).not.toMatch(/@container vv-ai[^{}]*\{[^}]*data-workbench-ai-thread-(?:search|rename|more|new)[^}]*display:\s*none/s);
    expect(ai).toContain('data-workbench-ai-header-mark=""');
    expect(ai).toContain('data-workbench-ai-header-title=""');
  });
});

describe('R589（B）：「停止」出现⛔ 再挤窄输入框', () => {
  const ai = stripComments(read('src/app/AIPanel.tsx'));
  const controls = stripComments(read('src/app/AgentComposerControls.tsx'));

  it('输入框占满整行（⛔ 留一条会被兄弟钮抢宽的 flex-basis）', () => {
    expect(ai, '输入框没改成独占一行').toContain("style={{ flex: '1 1 100%', minWidth: 0, resize: 'none'");
    expect(ai, '旧的 140px basis 还在＝轮态一变就抖').not.toContain("flex: '1 1 140px'");
  });

  it('钮行右对齐（⛔ 把发送/停止甩到左边＝换了张脸）', () => {
    expect(controls, 'composer 附件行没把发送/停止定在右端').toContain('<div data-workbench-ai-attachment-actions="" style={{ flex: \'none\', display: \'inline-flex\', alignItems: \'center\', gap: 6 }}>{attachmentActions}</div>');
  });

  it('「停止」仍由轮态条件挂载（⛔ 用常驻占位/visibility 换宽度稳定——那会多出一颗可聚焦的死钮，R582 刚清过）', () => {
    const open = ai.indexOf('<AuiIf condition=');
    const cancel = ai.indexOf('<ComposerPrimitive.Cancel');
    expect(open, 'AuiIf 不在了').toBeGreaterThan(-1);
    expect(cancel, '停止钮不在了').toBeGreaterThan(open);   // 跨度⛔ 用定长正则咬（那两行间有真判据）
    expect(ai, '挂载条件不再是「有助手消息在 running」＝停止的语义漂了')
      .toContain("msgs.some((m) => m.role === 'assistant' && m.status?.type === 'running')");
    expect(ai, '⛔ 常驻占位把停止藏起来＝Tab 序里多一颗假的').not.toMatch(/data-workbench-ai-stop[\s\S]{0,400}visibility: 'hidden'/);
  });
});
