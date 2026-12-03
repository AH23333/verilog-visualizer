import { useEffect } from 'react';

/**
 * R667dx：模态框的 Escape 关闭。
 * 旧形只认「点遮罩」和右上角 ×，键盘用户没有退路；这里统一挂 window keydown，
 * 卸载即摘，避免模态关了监听还留在册。
 */
export function useEscapeClose(onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}
