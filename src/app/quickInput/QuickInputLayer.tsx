/**
 * QuickInput 服务层的渲染面——订阅模块级单例队列的队首，portal 到 body 渲染。
 * 风格与既有 modal 对齐：遮罩 `var(--bg-overlay)`・面板 `var(--menu-bg)`・z-[2100]・
 * data-vv-ok / data-vv-cancel 稳定锚（R241 家族，Playwright 闸门认它）。键盘全流程：
 *   input   Enter 提交・ESC 取消・Tab 焦点不逃逸
 *   confirm Enter 确认・ESC 取消・Tab 焦点不逃逸
 *   pick    ↑/↓ 移动・Enter 选中・ESC 取消・随敲随模糊过滤
 * 挂载点＝src/app/main.tsx（⛔ 动 IdeShell.tsx）。
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TriangleAlert } from 'lucide-react';
import { t } from '../../i18n';
import { imeComposing, claimEsc, escBelongsTo, releaseEsc } from '../keyboardGuards';
import {
  finishRequest, getActiveRequest, subscribeQuickInput, fuzzyFilter, initialPickIndex, pickIndexAfterQuery,
  type InputBoxOptions, type ConfirmBoxOptions, type PickBoxOptions, type QuickPickItem, type PickRememberResult,
} from './quickInputService';

/** R887：option 的 DOM id 只吃行号——item.id 可能是工程路径，空白在 HTML id 中非法，
 *  aria-activedescendant 会被拆成多段 IDREF，屏幕阅读器找不到活动行。 */
export const quickPickOptionId = (index: number): string => `qi-opt-${index}`;

/** 面板内焦点陷阱：Tab 只在弹窗可聚焦元素间循环，⛔ 逃逸到遮罩后的应用。 */
function trapTab(e: RKeyboardEvent, panelRef: { current: HTMLElement | null }): void {
  if (e.key !== 'Tab' || !panelRef.current) return;
  // R667uk：只收真 Tab 停点——tabindex=-1 的 option 行、disabled 钮、隐藏结点都不算；
  // 旧形把 option 行也收进 first/last，Shift+Tab 会把人送到一颗浏览器本该跳过的行上。
  const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
    'input, button, select, textarea, a[href], [tabindex]',
  )).filter((el) => !el.hasAttribute('disabled')
    && el.tabIndex >= 0
    && !el.closest('[hidden], [aria-hidden="true"]'));
  if (nodes.length === 0) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
}

/** 焦点归还主人（批次③ a11y 硬指标——VS Code quick-input 关掉后焦点回触发元素）：
 *  **首渲染**（DOM 改动前）记下当时焦点——⛔ 放 effect 里记（各 View 的延时 focus 已把焦点抢走，
 *  记到的＝弹框自己）；卸载时原件还在文档才归还（触发钮可能已随重渲染消失＝跳过，⛔ 空转）。 */
function useFocusReturn(id: number) {
  const prev = useRef<Element | null>(typeof document !== 'undefined' ? document.activeElement : null);
  useEffect(() => () => {
    const el = prev.current as HTMLElement | null;
    if (el && document.contains(el) && typeof el.focus === 'function') el.focus();
  }, [id]);
}

const overlayStyle: CSSProperties = { background: 'var(--bg-overlay)' };
const panelStyle: CSSProperties = { background: 'var(--menu-bg)', borderColor: 'var(--border)' };
const inputStyle: CSSProperties = {
  background: 'var(--input-bg)', color: 'var(--text)', border: '1px solid var(--input-border)',
  borderRadius: 'var(--radius-md)', padding: '7px 10px', fontSize: 'var(--fs-md)', width: '100%',
};
const btnGhost: CSSProperties = { background: 'transparent', borderColor: 'var(--border)', color: 'var(--text-secondary)' };

function InputView({ o, onDone }: { o: InputBoxOptions; onDone: (v: string | undefined) => void }) {
  const [value, setValue] = useState(o.value ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      if (o.selectBasename !== false) {
        const v = el.value;
        const dot = v.lastIndexOf('.');
        el.setSelectionRange(0, dot > 0 ? dot : v.length);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [o.selectBasename]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) { setError(t('名称不能为空。')); return; }
    const err = o.validate?.(trimmed) ?? null;
    if (err) { setError(err); return; }
    onDone(trimmed);
  };

  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center" style={overlayStyle} onClick={() => onDone(undefined)}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={o.title ?? o.prompt ?? t('输入内容')}
        data-fs-dialog={o.anchor}
        className="animate-fade-in w-[400px] max-w-[92vw] rounded-xl border shadow-2xl" style={panelStyle}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape' && !imeComposing(e.nativeEvent) && escBelongsTo('ide-quickinput')) { e.preventDefault(); onDone(undefined); } trapTab(e, panelRef); }}>
        <div className="px-5 pt-4 pb-2">
          {o.title && <span className="text-[var(--fs-lg)] font-semibold" style={{ color: 'var(--text)' }}>{o.title}</span>}
        </div>
        <div className="px-5 pb-4 flex flex-col gap-2">
          {o.prompt && <label htmlFor="qi-input" className="text-[var(--fs-sm)]" style={{ color: 'var(--text-secondary)' }}>{o.prompt}</label>}
          <input
            id="qi-input"
            ref={inputRef}
            className="vv-quick-input"
            value={value}
            placeholder={o.placeHolder}
            aria-label={o.prompt ? undefined : (o.title || o.placeHolder || t('输入'))}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'qi-error' : undefined}
            style={{ ...inputStyle, borderColor: error ? 'var(--danger)' : 'var(--input-border)' }}
            onChange={(e) => { setValue(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) { e.preventDefault(); submit(); } }}
          />
          {error && <span id="qi-error" role="alert" className="text-[var(--fs-sm)]" style={{ color: 'var(--danger)', overflowWrap: 'anywhere' }}>{error}</span>}
          <div className="flex justify-end gap-2 mt-2">
            <button type="button" data-vv-cancel="" onClick={() => onDone(undefined)}
              className="px-4 h-[28px] rounded-md border cursor-pointer text-[var(--fs-md)]" style={btnGhost}>
              {o.cancelLabel ?? t('取消')}
            </button>
            <button type="button" data-vv-ok="" onClick={submit}
              className="px-4 h-[28px] rounded-md border-0 cursor-pointer text-[var(--fs-md)] font-semibold"
              style={{ background: 'var(--button-bg)', color: 'var(--button-fg)' }}>
              {o.confirmLabel ?? t('确定')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConfirmView({ o, onDone }: { o: ConfirmBoxOptions; onDone: (v: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // R721：危险确认的默认焦点必须落在「取消」——旧形 mount 即 focus 确认钮，
  // 用户顺手一个 Enter 就把删除/杀进程执行了。普通确认仍focus「确定」承接 Enter。
  useEffect(() => { const timer = setTimeout(() => (o.danger ? cancelRef.current : okRef.current)?.focus(), 0); return () => clearTimeout(timer); }, [o.danger]);

  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center" style={overlayStyle} onClick={() => onDone(false)}>
      <div ref={panelRef} role="alertdialog" aria-modal="true" aria-label={o.title}
        data-quick-confirm={o.anchor ?? ''}
        className="animate-fade-in w-[420px] max-w-[92vw] rounded-xl border shadow-2xl" style={panelStyle}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // R531·U13：escBelongsTo 守卫——审批卡等更上层后开＝让路（⛔ 用户填一半的改名框被连坐取消）。
          if (e.key === 'Escape' && escBelongsTo('ide-quickinput')) { e.preventDefault(); onDone(false); }
          // Enter＝聚焦按钮的原生 click 承接（mount 即 focus 确认钮，L124）——审查 N4：原「Enter &&
          // e.target===panelRef」分支是死码（panel 无 tabIndex 永不获焦），已删。
          trapTab(e, panelRef);
        }}>
        <div className="px-5 pt-4 pb-1 flex items-center gap-2.5">
          {o.danger && <TriangleAlert aria-hidden="true" size={17} style={{ color: 'var(--danger)', flexShrink: 0 }} />}
          <span className="text-[var(--fs-lg)] font-semibold" style={{ color: 'var(--text)' }}>{o.title}</span>
        </div>
        <div className="px-5 pb-4">
          <p className="text-[var(--fs-md)] leading-relaxed m-0" style={{ color: 'var(--text-secondary)' }}>{o.message}</p>
          {o.detail && <p className="text-[var(--fs-sm)] mt-1.5 mb-0 font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{o.detail}</p>}
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" data-vv-cancel="" ref={cancelRef} onClick={() => onDone(false)}
              className="px-4 h-[28px] rounded-md border cursor-pointer text-[var(--fs-md)]" style={btnGhost}>
              {o.cancelLabel ?? t('取消')}
            </button>
            <button type="button" data-vv-ok="" ref={okRef} onClick={() => onDone(true)}
              className="px-4 h-[28px] rounded-md border-0 cursor-pointer text-[var(--fs-md)] font-semibold"
              style={{ background: o.danger ? 'var(--danger)' : 'var(--button-bg)', color: 'var(--button-fg)' }}>
              {o.confirmLabel ?? t('确定')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PickView<T extends QuickPickItem>({ o, onDone }: { o: PickBoxOptions<T>; onDone: (v: T | PickRememberResult<T> | undefined) => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(() => initialPickIndex(o.items, o.activeId));
  const [remember, setRemember] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => fuzzyFilter(o.items, query, o.matchOn ?? 'label'), [o.items, query, o.matchOn]);

  useEffect(() => { const timer = setTimeout(() => inputRef.current?.focus(), 0); return () => clearTimeout(timer); }, []);
  useEffect(() => { setIndex((i) => Math.min(Math.max(0, i), Math.max(0, items.length - 1))); }, [items.length]);
  // R667l：当前值在长清单尾部时也要在首屏看见——活动行随 index 滚进最近视口（⛔ 盲高亮屏外行）。
  useEffect(() => { (listRef.current?.children[index] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); }, [index]);

  // 批次⑭：`rememberLabel` 设了＝结算交 `{item, remember}`；⛔ 设了而裸项回（调用方拿不到勾没勾）。
  // Esc/遮罩取消＝undefined（⛔ 折成任何默认项——询问框的取消＝这件事没发生，同 VS Code）。
  const pick = (it: T | undefined) => {
    if (it === undefined) { onDone(undefined); return; }
    onDone(o.rememberLabel ? { item: it, remember } : it);
  };
  const onKey = (e: RKeyboardEvent) => {
    // R516·U1：IME 组合态整颗短路——组合态的 Enter/Esc/↑↓ 全归输入法（确认候选/取消候选/
    // 翻候选），⛔ 误选第 0 项或整框取消（受控 query 此刻还是拼音串）。
    if (imeComposing(e.nativeEvent)) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      // R902：零匹配时 items[index]＝undefined，旧形直接 pick(undefined) 被 finishRequest 当「取消」——
      // 用户只是想确认筛选词，回车却把整张选择框关掉。无活动项就什么都不做。
      if (items[index]) pick(items[index]);
    }
    else if (e.key === 'Escape' && escBelongsTo('ide-quickinput')) { e.preventDefault(); pick(undefined); }
  };

  return (
    // U3（体验走查卷五）：pick 脸对表命令面板 `.vv-palette` 真值——顶偏 12%・宽 600・圆角 6・
    // 列表帽 340（旧形全屏居中＋420＋rounded-xl＝同产品两副 QuickPick 脸）。confirm/input 的
    // 对话框形（居中窄卡）是 VS Code dialog 语义，⛔ 跟本刀——只有"选择清单"这族归一。
    // R972：360 高视口下 340 列表＋输入＋记住行＝432，底缘 475 出屏 115px；
    // R972／R976：面板吃「100vh−12vh−28px」帽（12vh 顶偏＋状态栏 24px＋4px 空隙），列表 flex:1/minHeight:0 在帽内收缩。
    <div className="fixed inset-0 z-[2100] flex items-start justify-center pt-[12vh]" style={overlayStyle} onClick={() => pick(undefined)}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={o.title ?? t('选择')}
        data-quick-pick={o.anchor ?? ''}
        className="animate-fade-in w-[600px] max-w-[92vw] rounded-[6px] border shadow-2xl flex flex-col overflow-hidden" style={{ ...panelStyle, maxHeight: 'calc(100vh - 12vh - 28px)' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => trapTab(e, panelRef)}>
        {o.title && <div className="px-4 pt-3 pb-1"><span className="text-[var(--fs-md)] font-semibold" style={{ color: 'var(--text)' }}>{o.title}</span></div>}
        <div className="px-3 py-2" style={{ borderBottom: '1px solid var(--border)' }}>
          {/* 批次③：组合框语义照 cmdk/WAI-ARIA 档——input＝combobox 指 listbox，活动行走
              aria-activedescendant（焦点恒住输入框，⛔ 每拍把 DOM 焦点搬列表行）。 */}
          <input ref={inputRef} value={query} placeholder={o.placeHolder} style={inputStyle} className="vv-quick-input"
            aria-label={o.title ?? o.placeHolder ?? t('快速选择')}
            role="combobox" aria-expanded="true" aria-controls="qi-list" aria-autocomplete="list"
            aria-activedescendant={items[index] ? quickPickOptionId(index) : undefined}
            onChange={(e) => { const q = e.target.value; setQuery(q); setIndex(pickIndexAfterQuery(q, o.items, o.activeId)); }} onKeyDown={onKey} />
        </div>
        <div ref={listRef} id="qi-list" role="listbox" aria-label={o.title ?? t('选择')} className="overflow-y-auto" style={{ maxHeight: 340, flex: 1, minHeight: 0 }}>
          {items.map((it, i) => (
            <button type="button" key={it.id} id={quickPickOptionId(i)} role="option" aria-selected={i === index} tabIndex={-1}
              data-quick-pick-item={it.id} onClick={() => pick(it)}
              onMouseEnter={() => setIndex(i)}
              className="w-full text-left px-4 py-2 cursor-pointer border-0 block"
              style={{ minWidth: 0, overflowWrap: 'anywhere', background: i === index ? 'var(--surface-hover)' : 'transparent', color: 'var(--text)' }}>
              <span className="text-[var(--fs-md)]" style={{ fontWeight: 500 }}>{it.label}</span>
              {it.description && <span className="ml-2 text-[var(--fs-sm)]" style={{ color: 'var(--text-secondary)' }}>{it.description}</span>}
              {it.detail && <div className="text-[var(--fs-sm)] font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{it.detail}</div>}
            </button>
          ))}
        </div>
        {/* R907：空态是 listbox 的兄弟，⛔ 塞进 listbox——status 不是 option/group，axe 判 critical。 */}
        {items.length === 0 && (
          <div role="status" className="px-4 py-6 text-center text-[var(--fs-md)]" style={{ color: 'var(--text-muted)' }}>{t('没有匹配的项')}</div>
        )}
        {/* 批次⑭：「记住我的选择」复选框（设了 rememberLabel 才画；⛔ 设了而裸项回）。 */}
        {o.rememberLabel && (
          <div className="px-4 py-2 flex items-center gap-2" style={{ borderTop: '1px solid var(--border)' }}>
            <input type="checkbox" id="qi-remember" checked={remember} data-quick-remember
              onChange={(e) => setRemember(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
            <label htmlFor="qi-remember" className="text-[var(--fs-sm)]" style={{ color: 'var(--text-secondary)', cursor: 'pointer' }}>{o.rememberLabel}</label>
          </div>
        )}
      </div>
    </div>
  );
}

function ActiveView({ req }: { req: NonNullable<ReturnType<typeof getActiveRequest>> }): ReactNode {
  useFocusReturn(req.id);   // 批次③：三模（input/confirm/pick）共用一颗归还主人（key＝req.id 换请求重记）
  // R531·U13（16 号档 P3）：Esc 在场报到（请求在队＝台账上有我；请求结算/卸载即销账——key=req.id
  //  换请求重挂，报到幂等不叠账）。守卫分住三模各自的 Esc 点（escBelongsTo——更上层后开＝让路）。
  useEffect(() => {
    claimEsc('ide-quickinput');
    return () => releaseEsc('ide-quickinput');
  }, []);
  if (req.kind === 'input') return <InputView o={req.o} onDone={(v) => finishRequest(req, v)} />;
  if (req.kind === 'confirm') return <ConfirmView o={req.o} onDone={(v) => finishRequest(req, v)} />;
  return <PickView o={req.o} onDone={(v) => finishRequest(req, v)} />;
}

/** 服务层渲染入口：挂到 main.tsx（portal 到 body，⛔ 占布局）。 */
export default function QuickInputLayer(): ReactNode {
  const active = useSyncExternalStore(subscribeQuickInput, getActiveRequest, getActiveRequest);
  if (!active) return null;
  return createPortal(<ActiveView key={active.id} req={active} />, document.body);
}
