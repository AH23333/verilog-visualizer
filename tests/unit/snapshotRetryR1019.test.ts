/**
 * R1019 闸：快照读盘失败只有「关闭」，用户只能关框再重开才能重读。
 *
 * 真窗（modal-harness-en.html?which=snapshot&err=1，800/320/280×360）：
 * 错误段是 `role=alert` 的长路径，面板里唯一按钮是 `Close`。R1015 已给检查点
 * 错误态补了重试，快照这条同族路径仍缺；`useSnapshots` 的 `pull` 也藏在
 * `openDialog` 内部，外部没有重拉臂。
 *
 * 修法：坞暴露 `reload`，`SnapshotEntry` 传给对话；错误段变成「正文 + 重试」
 * 一行，按钮只在父层给 `onRetry` 时出现（独立 harness 不传则保持旧形）。
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SnapshotDialog } from '../../src/components/SnapshotDialog';

const read = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

const props = {
  docName: 'top.v',
  data: null,
  loading: false,
  err: 'C:/snapshots/top.v/index.jsonl: EACCES permission denied',
  busySeq: null,
  onRestore: () => { /* noop */ },
  onClose: () => { /* noop */ },
};

describe('R1019 ①：错误态的重试钮只在父层给回调时出现', () => {
  it('给 onRetry：错误正文仍是 alert，重试钮在册；不给：不画重试钮', () => {
    const withRetry = renderToStaticMarkup(React.createElement(SnapshotDialog, { ...props, onRetry: () => { /* noop */ } }));
    expect(withRetry).toContain('data-snap-error');
    expect(withRetry).toContain('role="alert"');
    expect(withRetry).toContain('data-snap-retry');
    expect(withRetry).toContain('没能问出版本清单');

    const withoutRetry = renderToStaticMarkup(React.createElement(SnapshotDialog, props));
    expect(withoutRetry).toContain('data-snap-error');
    expect(withoutRetry).not.toContain('data-snap-retry');
  });
});

describe('R1019 ②：坞的重拉臂接回真实入口', () => {
  it('useSnapshots 暴露 reload；SnapshotEntry 把它递给对话', () => {
    const hook = read('src/hooks/useSnapshots.ts');
    expect(hook).toContain('const reload = useCallback(');
    expect(hook).toContain('reload: () => void;');
    expect(hook).toContain('openDialog, close, restore, reload');
    const entry = read('src/components/SnapshotEntry.tsx');
    expect(entry).toContain('onRetry={dock.reload}');
  });
});
