/**
 * R423／#202 后半：externalChange.ts 判据层纯逻辑单测（node 直跑，⛔ DOM/react）。
 *
 * 钉的面：
 *   a 内容指纹（确定性・内容敏感・长度进串——同 hash 不同长的碰撞也露馅・格式）；
 *   b watch 拍三分判定（same→none・干净→reload・脏→ask）；
 *   c 抖动闸（窗内不吃・到点吃・初值恒真・窗宽可换）；
 *   d 三选一结算九宫格（watch/save/manual × keep/discard/取消——含点「取消」项与 ESC 同路）；
 *   e 摆框文案（title 点名文件名・三 item id・save 语境 keep 描述换话）。
 * 总线（notifyFsTick/onFsTick/requestSourceReload/onSourceReload）要 window，住在壳侧接线钉
 * （ideShell.test ⑩f/⑪d）里咬字面，不在本颗纯逻辑层重复造 DOM 桩。
 */
import { describe, it, expect } from 'vitest';
import {
  fingerprint, decideExternalAction, shouldRunCheck, resolveConflictChoice, conflictPickOptions,
} from '../../src/app/externalChange';

describe('a 内容指纹（fingerprint）', () => {
  it('确定性：同文同串（对账比的是串，漂了＝每拍都误报外部改动）', () => {
    expect(fingerprint('module a; endmodule')).toBe(fingerprint('module a; endmodule'));
  });
  it('内容敏感：一字之差两串', () => {
    expect(fingerprint('module a; endmodule')).not.toBe(fingerprint('module b; endmodule'));
  });
  it('长度进串：不同长必不同（hash 碰撞也拦得住）', () => {
    expect(fingerprint('abc')).not.toBe(fingerprint('abcd'));
    expect(fingerprint('')).not.toBe(fingerprint('a'));
  });
  it('格式＝长度:十六进制', () => {
    expect(fingerprint('hello')).toMatch(/^5:[0-9a-f]+$/);
  });
});

describe('b watch 拍三分（decideExternalAction）', () => {
  it('盘上还是认识的那份＝none（脏不脏都不动——自家写盘回声拍落这里）', () => {
    expect(decideExternalAction({ dirty: false, same: true })).toBe('none');
    expect(decideExternalAction({ dirty: true, same: true })).toBe('none');
  });
  it('变了＋干净缓冲＝reload（自动重读，⛔ 问一堆没改过的东西）', () => {
    expect(decideExternalAction({ dirty: false, same: false })).toBe('reload');
  });
  it('变了＋脏缓冲＝ask（三选一摆框——⛔ 静默盖任何一边）', () => {
    expect(decideExternalAction({ dirty: true, same: false })).toBe('ask');
  });
});

describe('c 抖动闸（shouldRunCheck——宿主 400ms 合并窗后 webview 侧仍可能连发）', () => {
  it('初值 0＝首拍恒真', () => {
    expect(shouldRunCheck(1000, 0)).toBe(true);
  });
  it('窗内连发不吃', () => {
    expect(shouldRunCheck(1300, 1000)).toBe(false);
    expect(shouldRunCheck(1399, 1000)).toBe(false);
  });
  it('到点吃（≥窗宽）', () => {
    expect(shouldRunCheck(1400, 1000)).toBe(true);
    expect(shouldRunCheck(2000, 1000)).toBe(true);
  });
  it('窗宽可换（补核拍走 force 不吃这闸——住在调用端）', () => {
    expect(shouldRunCheck(1100, 1000, 50)).toBe(true);
    expect(shouldRunCheck(1100, 1000, 200)).toBe(false);
  });
});

describe('d 三选一结算九宫格（resolveConflictChoice）', () => {
  it('watch：keep＝acknowledge・discard＝reload・取消/点取消项＝noop（下次拍再问）', () => {
    expect(resolveConflictChoice('keep', 'watch')).toBe('acknowledge');
    expect(resolveConflictChoice('discard', 'watch')).toBe('reload');
    expect(resolveConflictChoice(undefined, 'watch')).toBe('noop');
    expect(resolveConflictChoice('cancel', 'watch')).toBe('noop');
  });
  it('save：keep＝overwrite-save（显式选的覆盖）・discard＝reload-abort-save・取消＝abort-save（⛔ 静默盖）', () => {
    expect(resolveConflictChoice('keep', 'save')).toBe('overwrite-save');
    expect(resolveConflictChoice('discard', 'save')).toBe('reload-abort-save');
    expect(resolveConflictChoice(undefined, 'save')).toBe('abort-save');
    expect(resolveConflictChoice('cancel', 'save')).toBe('abort-save');
  });
  it('manual：discard＝reload・keep/取消＝noop（用户就是想看编辑器里这份）', () => {
    expect(resolveConflictChoice('keep', 'manual')).toBe('noop');
    expect(resolveConflictChoice('discard', 'manual')).toBe('reload');
    expect(resolveConflictChoice(undefined, 'manual')).toBe('noop');
    expect(resolveConflictChoice('cancel', 'manual')).toBe('noop');
  });
});

describe('e 摆框文案（conflictPickOptions）', () => {
  it('title 点名文件名＋「盘上已被外部修改」（⛔ 无名的通用告警框）', () => {
    const o = conflictPickOptions('top.v', 'watch');
    expect(o.title).toContain('top.v');
    expect(o.title).toContain('盘上已被外部修改');
  });
  it('三 item id＝keep/discard/cancel（结算九宫格的入参契约）', () => {
    const o = conflictPickOptions('a.v', 'save');
    expect(o.items.map((i) => i.id)).toEqual(['keep', 'discard', 'cancel']);
    expect(o.items[0].label).toBe('保留我的版本');
    expect(o.items[1].label).toBe('丢弃我的改动并重新加载');
    expect(o.items[2].label).toBe('取消');
  });
  it('save 语境的 keep 描述＝「覆盖盘上外部改动」；watch/manual＝「不重载」', () => {
    expect(conflictPickOptions('a.v', 'save').items[0].description).toContain('覆盖盘上外部改动');
    expect(conflictPickOptions('a.v', 'watch').items[0].description).toContain('不重载');
    expect(conflictPickOptions('a.v', 'manual').items[0].description).toContain('不重载');
  });
  it('discard 描述点名代价（未保存的改动会丢失）', () => {
    expect(conflictPickOptions('a.v', 'watch').items[1].description).toContain('未保存的改动会丢失');
  });
});
