import { useEffect, useRef } from 'react';

/**
 * R667fo：模态框打开即把焦点搬进面板（键盘用户不再从 body 起 Tab）。
 * 面板须带 tabIndex={-1}；返回的 ref 挂到面板本身。
 * 关闭后的还位由 useEscapeClose 负责（两者成对使用）。
 */
export function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return ref;
}
