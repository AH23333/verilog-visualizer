import { useEffect, useRef, useState } from 'react';

/**
 * R667dx：模态框的 Escape 关闭。
 * 旧形只认「点遮罩」和右上角 ×，键盘用户没有退路；这里统一挂 window keydown，
 * 卸载即摘，避免模态关了监听还留在册。
 *
 * R667fm：卸载时把焦点还给开框前那颗元素（键盘用户关完框不再落回 body）。
 * 回调走 ref（父层重渲染换 onClose 身份时⛔ 拆重挂监听——重挂会把「原焦点」记成框内那颗）。
 */
export function useEscapeClose(onClose: () => void): void {
  const latest = useRef(onClose);
  latest.current = onClose;
  // R667fy（真窗抓到的还位落空）：原形在 effect 里记 activeElement；但同帧 useDialogFocus 的
  // effect 先跑、已把焦点移进面板，于是「原焦点」被记成面板自己，卸载时面板已断开＝还回 body。
  // R667lm：改用 useState 惰性初值——仍在渲染期只读一次，effect 顺序⛔ 影响它；cleanup 拿稳定值。
  const [prevFocus] = useState<HTMLElement | null>(
    typeof HTMLElement !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (prevFocus?.isConnected) prevFocus.focus();
    };
  }, [prevFocus]);
}
