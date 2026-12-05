import { useEffect, useRef } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const DIALOG = '[role="dialog"], [role="alertdialog"]';

/** R886：焦点落在另一张后开的对话框里时，底层对话框的 document 捕获段必须让路。
 *  旧形不分层：QuickInput 叠在 ExprGen 上，Tab 一按就被底层 trap 抢回底层输入框。
 *  `modal === root` / `modal.contains(root)`＝同一张框（root 可能是 role=dialog 的内层面板），照常 trap；
 *  其它 modal（兄弟、后开、root 内嵌的新框）＝别人持有焦点，本层不拦。 */
export function dialogOwnsFocus(root: HTMLElement, active: Element | null): boolean {
  const modal = active?.closest?.(DIALOG) as HTMLElement | null;
  return !modal || modal === root || modal.contains(root);
}

/**
 * R667fo：模态框打开即把焦点搬进面板（键盘用户不再从 body 起 Tab）。
 * 面板须带 tabIndex={-1}；返回的 ref 挂到面板本身。
 * 关闭后的还位由 useEscapeClose 负责（两者成对使用）。
 *
 * R667fq：Tab / Shift+Tab 在面板内成环——焦点不再从末颗按钮跑回底下的工作台。
 */
export function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      // R886：上层对话框（QuickInput 等）持有焦点时，本层不拦 Tab。
      if (!dialogOwnsFocus(root, document.activeElement)) return;
      const nodes = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((el) => (el.offsetParent !== null || el === document.activeElement)
          && el.tabIndex >= 0
          && !el.closest('[aria-hidden="true"], [inert]'));
      if (nodes.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  return ref;
}
