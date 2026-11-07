// 审查 C1：外部 OS 文件拖入窗级兜底（dragOpen.installExternalDropGuard）。
// node 环境跑（无 jsdom 依赖）：host 用 EventTarget 伪窗，dataTransfer 是 defineProperty 挂的素对象。
import { describe, it, expect } from 'vitest';
import { installExternalDropGuard, setDraggingLeaves, clearDraggingLeaves } from '../../src/app/dragOpen';
import { getActiveNotices, dismissNotice } from '../../src/app/noticeService';

function fakeDragEvent(type: string, types: string[]): Event {
  const e = new Event(type, { cancelable: true, bubbles: true });
  Object.defineProperty(e, 'dataTransfer', { value: { types, dropEffect: 'move' } });
  return e;
}

describe('installExternalDropGuard（C1：外部 OS 文件拖入兜底）', () => {
  it('外部文件：dragover 拦截＋dropEffect=none；drop 拦截＋一句告知', () => {
    const host = new EventTarget();
    const off = installExternalDropGuard(host as unknown as Window);
    const over = fakeDragEvent('dragover', ['Files']);
    host.dispatchEvent(over);
    expect(over.defaultPrevented, 'dragover 不拦＝WebView2 缺省导航卸整窗').toBe(true);
    expect((over as unknown as DragEvent).dataTransfer!.dropEffect).toBe('none');
    const drop = fakeDragEvent('drop', ['Files']);
    host.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    const ns = getActiveNotices();
    expect(ns.some((n) => n.text.includes('不接受拖放')), 'drop 后要给一句告知（B72 改判：两区自理，兜底只盖其余面）').toBe(true);
    for (const n of ns) dismissNotice(n.id);
    off();
  });

  it('页内拖拽（types 无 Files）原样放行；拆卸后不再拦', () => {
    const host = new EventTarget();
    const off = installExternalDropGuard(host as unknown as Window);
    setDraggingLeaves(['a.v']);   // 页内拖拽态在场也不影响判据（判据＝types 含 Files）
    const over = fakeDragEvent('dragover', ['application/x-react-dnd']);
    host.dispatchEvent(over);
    expect(over.defaultPrevented, '页内拖拽被误吞＝拖到编辑区打不开').toBe(false);
    clearDraggingLeaves();
    off();
    const after = fakeDragEvent('dragover', ['Files']);
    host.dispatchEvent(after);
    expect(after.defaultPrevented, '拆卸闭包失效＝监听泄漏').toBe(false);
  });
});
