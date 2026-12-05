import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { nextMenuIndex } from './menuKeys';
import { imeComposing, claimEsc, escBelongsTo, releaseEsc } from '../app/keyboardGuards';
import { placeFloating, containingBlockSizeOf, type FloatBox } from './floatPlacement';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { toAriaShortcut } from '../app/commands/keybindings';

export interface ContextMenuItem {
  /** 菜单项文字；'---' 表示分隔线 */
  label: string;
  /**
   * 稳定锚（R241/#153）：活闸⛔ 再按上屏文案认菜单项（换语言的下一拍＝91 处全瞎）。
   * 有 id 的项渲染成 `data-vv-item="<id>"`——名字取自语义（rename/delete/paste…），⛔ 抄 label 的字面。
   */
  id?: string;
  /** 右侧灰色快捷键提示 */
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  action?: () => void;
  /**
   * 内联编辑项（避免用原生 prompt 弹窗）。提供后该项渲染为「标签 + 输入框」，
   * 回车提交。用于重命名 / 改位宽等需要输入参数的场景。
   */
  input?: {
    value: string;
    placeholder?: string;
    onCommit: (v: string) => void;
  };
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  /** 菜单身份锚（R244/#153）：渲染成 data-menu-id——活闸按它认「弹的是哪张菜单」，⛔ 按标题文案 */
  menuId?: string;
  /** 顶部小标题（可选） */
  title?: string;
  onClose: () => void;
}

export default function ContextMenu({ x, y, items, title, menuId, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null);
  // R531·U13（16 号档 P3）：Esc 台账报到键——每颗开着的菜单一颗 useId（多菜单并存各报各的，
  // 谁在最顶〔最后报到〕谁收这颗 Esc；⛔ 共用一颗常量 id＝先开的菜单被后开的顶账）。
  const escId = useId();

  // Esc 关窗的回调要经 ref：父组件每次渲染都新建箭头函数，把它写进依赖表＝每渲染一次就
  // "摘掉旧的、挂上新的"一轮，按下那一刻挂没挂上是运气（本仓 r84 实测：事件到了 document 而弹窗没关）。
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeRef.current();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      // R531·U13：escBelongsTo 守卫——更上层消费者（quickInput/审批卡…）后开＝让路，
      // ⛔ 一颗 Esc 连坐关掉人家底下的菜单。
      if (e.key === 'Escape' && escBelongsTo(escId)) closeRef.current();
    };

    claimEsc(escId);
    const timer = setTimeout(() => {
      // 必须用捕获阶段：画布里 jointjs 的 cell:pointerdown 会调用 evt.stopPropagation()，
      // 冒泡阶段挂在 document 上的监听器根本收不到画布上的左键按下，导致右键菜单
      // 弹出后在画布任意处左键都关不掉。捕获阶段先于目标触发，不受后代 stopPropagation 影响。
      document.addEventListener('mousedown', handleClick, true);
      document.addEventListener('pointerdown', handleClick, true);
      document.addEventListener('contextmenu', handleClick, true);
      document.addEventListener('keydown', handleKey);
    }, 0);

    return () => {
      releaseEsc(escId);
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClick, true);
      document.removeEventListener('pointerdown', handleClick, true);
      document.removeEventListener('contextmenu', handleClick, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [escId]);

  // 4-③ 全键盘面：开＝焦点进第一颗可用项（内联 input 的菜单＝它自己 autoFocus 照旧 ⛔ 抢）；
  // ↑/↓/Home/End 在可用项间走（VS Code 菜单同款）；关＝焦点还给打开前的元素
  // （⛔ 丢回 body＝键盘流断档——树行/按钮没了焦点环还得重新 Tab 半程）。
  useEffect(() => {
    const root = menuRef.current;
    if (!root) return;
    const prev = restoreFocusRef.current;
    const ae = document.activeElement as HTMLElement | null;
    if (!ae || !root.contains(ae)) {
      (root.querySelector('input') ?? root.querySelector('button:not([disabled])'))?.focus({ preventScroll: true });   // R587：⛔ 让聚焦把宿主面板卷走（↑↓ 走菜单内部那臂照旧不加）
    }
    const onNav = (e: KeyboardEvent): void => {
      // R667f（c28）：Tab/Shift+Tab＝收单（原生菜单同款）——旧形焦点可在钮间一路 Tab 出浮层，
      //  菜单照悬；更坏的是「悬停某行→Tab→回车」会跑相邻项（如「关闭其他」）。收单后由
      //  卸载清理把焦点还给开单前主人（见下方 prev.focus）。
      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const cur = document.activeElement as HTMLElement | null;
      if (cur && root.contains(cur) && cur.tagName === 'INPUT') return;   // 输入行里↑↓＝文本光标（⛔ 抢键）
      const btns = [...root.querySelectorAll<HTMLElement>('button:not([disabled])')];
      if (!btns.length) return;
      e.preventDefault();
      const next = nextMenuIndex(btns.length, btns.indexOf(cur as HTMLElement), e.key);
      if (next >= 0) btns[next].focus();
    };
    document.addEventListener('keydown', onNav);
    return () => {
      document.removeEventListener('keydown', onNav);
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });   // 元素还在才把焦点还它（已卸载＝算了）；R587：还焦点⛔ 顺手把宿主滚一段
    };
  }, []);

  // ⑩（R466 用户验收「沙盒画布右键菜单位置偏移」）：定位三件套，全部在挂载拍实测（⛔ 渲染期猜）。
  //
  //  ① 宿主包含块补偿。x/y 是 clientX/Y（**视口系**）；但桌面壳的 `.ide-panel-host` 带
  //     `contain: layout`（ide.css 有意为之——让画布浮钮等 fixed 悬浮件锚回面板盒），而
  //     contain:layout 会把 fixed 后代的**包含块**从视口拉回面板盒。菜单挂在面板里时，
  //     left/top 直接吃视口坐标＝差出「面板原点到视口原点」那一段（活动栏+侧栏+标题栏的
  //     偏移）＝用户看到的偏移正主。量法：先按 x/y 原样落位一帧，量「渲染位 − 期望位」
  //     ＝包含块的视口原点（cb 偏移）；落位换算 cssLeft = 视口期望位 − cb 偏移。没有 contain
  //     祖先（齿轮菜单/TabMenu 挂壳根）时 cb 偏移＝0，行为与普通 fixed 一致。
  //
  //  ② 边界翻转（VS Code 同款）：菜单右溢出＝整块翻到光标**左侧**；下溢出＝翻到光标**上方**；
  //     翻完仍装不下就夹回视口内（8px 边距）。
  //
  //  ③ 超长菜单：先把 maxHeight 放开到视口高度量**自然高**，再按落点给滚动上限
  //     （旧形 items.length × 52 估算在部件库 45+ 项时把菜单顶出屏——已在册退役）。
  const [pos, setPos] = useState(() => ({
    left: x, top: y,
    maxHeight: Math.max(140, window.innerHeight - 16),
  }));
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    // 入场动画（animate-scale-in）带 transform，会污染 getBoundingClientRect——量完再放行。
    const prevAnim = el.style.animation;
    el.style.animation = 'none';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.maxHeight = `${H - 16}px`;
    const r = el.getBoundingClientRect();
    const cbDx = r.left - x;   // 包含块视口原点 x（无 contain/transform 祖先＝0）
    const cbDy = r.top - y;
    const w = el.offsetWidth;  // 布局尺寸（offsetWidth/Height 不受 transform 影响）
    const h = el.offsetHeight;
    // ② 翻转＋夹紧（R587 改口）：边界＝**菜单真正的包含块**，⛔ 拿视口当边界。
    //   桌面壳里 `.ide-panel-host` 带 contain:layout ⇒ fixed 的包含块是那颗面板盒（比视口窄一整列
    //   侧栏＋一整列坞格）。旧形按视口判「装得下」：实测 x=1510、w=280、视口 1920 ⇒ 不翻转，可面板盒
    //   右缘在 1600 ⇒ 菜单 190px 出界 ⇒ ① 面板盒 scrollWidth 1252→1442（凭空可滚，聚焦一滚＝画布被
    //   卷走、右缘露底色）② 出界那截被隔壁 AI 面板坞格盖住（菜单困在包含块自己的层叠上下文里，
    //   z-index 翻不过去）＝用户报的「画布左移＋黑布遮菜单」。原点吃上面实测的 cbDx/cbDy，
    //   尺寸取带 contain 的那颗祖先的 padding box（＝left/top 计量的那一圈）；无此类祖先＝视口（旧行为）。
    const size = containingBlockSizeOf(el);
    const box: FloatBox = size
      ? { left: cbDx, top: cbDy, right: cbDx + size.w, bottom: cbDy + size.h }
      : { left: 0, top: 0, right: W, bottom: H };
    const placed = placeFloating(x, y, w, h, box, { w: W, h: H });
    el.style.animation = prevAnim;
    // ① 换算进包含块坐标系后再交给 React 渲染（layout effect 先于上屏，无跳闪）
    setPos({ left: placed.left - cbDx, top: placed.top - cbDy, maxHeight: placed.maxHeight });
    // 焦点滚动会卷回面板内容原点；定位完成后再无滚动聚焦。
    const focused = document.activeElement as HTMLElement | null;
    const focusTarget = focused && el.contains(focused)
      ? focused
      : el.querySelector<HTMLElement>('input') ?? el.querySelector<HTMLElement>('button:not([disabled])');
    focusTarget?.focus({ preventScroll: true });
  }, [x, y]);

  // R667f（c28）：行选中皮＝「指针悬停／键盘焦点」同一套（旧形只 hover 上色、焦点透明——
  //  键盘用户看不出选的是哪行；悬停也不移焦，回车跑首行）。底色取 --ide-list-hover：
  //  旧形 var(--surface) 与菜单底 --menu-bg 同为 #1f1f1f＝选中行零对比（幕验实读）。
  const paintItem = (el: HTMLElement, item: ContextMenuItem, on: boolean): void => {
    el.style.background = on ? (item.danger ? 'var(--danger-muted)' : 'var(--ide-list-hover)') : 'transparent';
    el.style.color = on
      ? (item.danger ? 'var(--danger-hover)' : 'var(--text)')
      : item.danger ? 'var(--danger)' : item.disabled ? 'var(--text-muted)' : 'var(--text-secondary)';
    // R990：行底换成 --ide-list-hover 后，快捷键提示仍是 --text-muted（#828294 压 #333 仅 3.35）；
    // 提示块跟着行色走，普通态退到 --text-secondary（5.29），悬停/聚焦升到 --text。
    const hint = el.querySelector<HTMLElement>('[data-ctx-hint]');
    if (hint) {
      hint.style.color = on
        ? (item.danger ? 'var(--danger-hover)' : 'var(--text)')
        : item.danger ? 'var(--danger)' : item.disabled ? 'var(--text-muted)' : 'var(--text-secondary)';
    }
  };
  return createPortal(
    <div
      ref={menuRef}
      data-context-menu=""
      data-menu-id={menuId}
      id={menuId ? `vv-menu-${menuId}` : undefined}
      role="menu"
      aria-label={title ?? t('上下文菜单')}
      className="animate-scale-in fixed z-[2300] py-2 select-none rounded-lg"
      style={{
        left: pos.left,
        top: pos.top,
        minWidth: 'min(280px, calc(100vw - 16px))',
        maxWidth: 'calc(100vw - 16px)',
        boxSizing: 'border-box',
        maxHeight: pos.maxHeight,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        background: 'var(--menu-bg)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {title && (
        <div
          className="px-3.5 pb-1.5 pt-0.5"
          title={title}
          style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {title}
        </div>
      )}
      {items.map((item, i) => {
        if (item.label === '---') {
          return <div key={i} role="separator" style={{ height: 1, margin: '3px 8px', background: 'var(--border)' }} />;
        }
        if (item.input) {
          return (
            <div key={i} data-vv-item={item.id ?? undefined} className="flex items-center gap-2 px-3.5 py-1.5">
              <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-md)', minWidth: 56 }}>{item.label}</span>
              <input
                autoFocus
                defaultValue={item.input.value}
                onFocus={(e) => e.currentTarget.select()}
                placeholder={item.input.placeholder}
                aria-label={item.label}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  // R516·U1：IME 组合态短路——「确认候选」的 Enter ⛔ 当提交（受控 value
                  // 此刻还是拼音串——拼音会当新名落盘）；组合态 Esc 归输入法 ⛔ 关菜单。
                  if (imeComposing(e.nativeEvent)) return;
                  if (e.key === 'Enter') {
                    item.input!.onCommit((e.target as HTMLInputElement).value);
                    onClose();
                  } else if (e.key === 'Tab') {
                    // R667f（c28）：Tab/Shift+Tab 在内联输入行＝提交并收单（失焦即提交的原生语义；
                    //  Esc 仍是取消）——旧形 stopPropagation 把 Tab 吞了，焦点钉在输入框里出不去。
                    e.preventDefault();
                    item.input!.onCommit((e.target as HTMLInputElement).value);
                    onClose();
                  } else if (e.key === 'Escape') {
                    onClose();
                  }
                }}
                className="flex-1 min-w-0 px-1.5 py-0.5 rounded border"
                style={{
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  borderColor: 'var(--border)',
                  fontSize: 'var(--fs-md)',
                }}
              />
            </div>
          );
        }
        return (
          <button type="button"
            key={i}
            data-vv-item={item.id ?? undefined}
            role="menuitem"
            aria-keyshortcuts={toAriaShortcut(item.hint)}
            onClick={() => {
              if (!item.disabled) {
                item.action?.();
                onClose();
              }
            }}
            disabled={item.disabled}
            className="flex w-full items-center justify-between gap-4 px-3.5 py-1.5 text-left border-0 transition-colors rounded-none"
            style={{
              background: 'transparent',
              color: item.danger ? 'var(--danger)' : item.disabled ? 'var(--text-muted)' : 'var(--text-secondary)',
              cursor: item.disabled ? 'default' : 'pointer',
              opacity: item.disabled ? 0.5 : 1,
              fontSize: 'var(--fs-md)',
            }}
            onMouseEnter={(e) => {
              if (!item.disabled) {
                // R667f：指针扫过＝焦点跟到该行（原生菜单同款）——回车才会跑用户指着的那条。
                e.currentTarget.focus();
                paintItem(e.currentTarget, item, true);
              }
            }}
            onMouseLeave={(e) => {
              // 焦点还在该行（悬停移焦后鼠标离开）＝保持选中皮，⛔ 把键盘焦点行抹黑。
              if (document.activeElement !== e.currentTarget) paintItem(e.currentTarget, item, false);
            }}
            onFocus={(e) => paintItem(e.currentTarget, item, true)}
            onBlur={(e) => paintItem(e.currentTarget, item, false)}
          >
            <span title={item.label} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
            {item.hint && (
              <span data-ctx-hint="" style={{ flex: 'none', color: 'var(--text-secondary)', fontSize: 'var(--fs-xs)' }}>{item.hint}</span>
            )}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

/** 供需要「先弹菜单、菜单项里再输入」的场景使用的受控版本（保持同一套样式）。 */
export function ContextMenuInputRow({
  label, value, placeholder, onCommit, onCancel,
}: {
  label: string; value: string; placeholder?: string;
  onCommit: (v: string) => void; onCancel: () => void;
}) {
  const [v, setV] = useState(value);
  return (
    <div className="flex items-center gap-2 px-3.5 py-1.5">
      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-md)', minWidth: 56 }}>{label}</span>
      <input
        autoFocus
        value={v}
        onFocus={(e) => e.currentTarget.select()}
        placeholder={placeholder}
        aria-label={label}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (imeComposing(e.nativeEvent)) return;
          if (e.key === 'Enter') onCommit(v);
          else if (e.key === 'Escape') onCancel();
        }}
        className="flex-1 min-w-0 px-1.5 py-0.5 rounded border"
        style={{ background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)', fontSize: 'var(--fs-md)' }}
      />
    </div>
  );
}
