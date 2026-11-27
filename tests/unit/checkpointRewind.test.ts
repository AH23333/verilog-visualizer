/**
 * 批②第二块：线程截枝纯逻辑的尺（反向自证＝逐条断言形状，摘掉任何一支对应格当场红）。
 * 形状照 `@assistant-ui/core` message-repository 实读：{headId, messages:[{message,parentId}]} 一颗树。
 */
import { describe, it, expect } from 'vitest';
import { branchAppendMessage, branchEventBelongsToRequest, checkpointEventBelongsToConversation, regenerationTarget, truncateAtUserOrdinal, userMessageCount, userOrdinalForMessage } from '../../src/app/checkpointRewind';
import type { CompleteAttachment, ExportedMessageRepository, ThreadUserMessage } from '@assistant-ui/react';

type Msg = ExportedMessageRepository['messages'][number];
const m = (id: string, role: 'user' | 'assistant', parentId: string | null): Msg =>
  // 夹具只喂截枝逻辑读的三颗键（id/role/parent 链）——ThreadMessage 全形（metadata/status…）与判据无关，强转收窄
  ({ message: { id, role, content: [], createdAt: new Date(0) } as unknown as Msg['message'], parentId });

/** 线性夹具：u1→a1→u2→a2→u3→a3，head＝a3。 */
function linear(): ExportedMessageRepository {
  return {
    headId: 'a3',
    messages: [
      m('u1', 'user', null),
      m('a1', 'assistant', 'u1'),
      m('u2', 'user', 'a1'),
      m('a2', 'assistant', 'u2'),
      m('u3', 'user', 'a2'),
      m('a3', 'assistant', 'u3'),
    ],
  };
}

describe('checkpointEventBelongsToConversation（迟到回滚的会话归属）', () => {
  const binding = { localThreadId: 'thread-a', ocSessionId: 'ses-a' };

  it('同会话＋同模型会话＝收；缺身份字段的旧事件仍按当前本地会话收', () => {
    expect(checkpointEventBelongsToConversation({ localThreadId: 'thread-a', ocSessionId: 'ses-a' }, binding, 'thread-a')).toBe(true);
    expect(checkpointEventBelongsToConversation({}, binding, 'thread-a')).toBe(true);
    expect(checkpointEventBelongsToConversation({ localThreadId: 'thread-a' }, binding, 'thread-a')).toBe(true);
  });

  it('已切到别会话＝迟到事件不截新线程（⛔ 旧回滚穿墙）', () => {
    expect(checkpointEventBelongsToConversation({ localThreadId: 'thread-a', ocSessionId: 'ses-a' }, binding, 'thread-b')).toBe(false);
  });

  it('本地会话或模型会话对不上＝不冒领', () => {
    expect(checkpointEventBelongsToConversation({ localThreadId: 'thread-b', ocSessionId: 'ses-a' }, binding, 'thread-a')).toBe(false);
    expect(checkpointEventBelongsToConversation({ localThreadId: 'thread-a', ocSessionId: 'ses-b' }, binding, 'thread-a')).toBe(false);
  });

  it('未绑定模型会话时接受宿主补发的模型身份（latest legacy 路径）', () => {
    expect(checkpointEventBelongsToConversation(
      { localThreadId: 'thread-a', ocSessionId: 'ses-latest' },
      { localThreadId: 'thread-a' },
      'thread-a',
    )).toBe(true);
  });
});

describe('truncateAtUserOrdinal（批②第二块：回滚截枝）', () => {
  it('截到第 2 条用户消息前：u2 及之后全摘，head 落 a1', () => {
    const out = truncateAtUserOrdinal(linear(), 2);
    expect(out.cut).toBe(true);
    expect(out.dropped).toBe(4); // u2 a2 u3 a3
    expect(out.repo.headId).toBe('a1');
    expect(out.repo.messages.map((x) => x.message.id)).toEqual(['u1', 'a1']);
  });

  it('截到第 1 条前＝整树清空（head null）；截到最后一条前＝只摘最后一轮', () => {
    const first = truncateAtUserOrdinal(linear(), 1);
    expect(first.cut).toBe(true);
    expect(first.dropped).toBe(6);
    expect(first.repo.headId).toBeNull();
    expect(first.repo.messages).toEqual([]);
    const last = truncateAtUserOrdinal(linear(), 3);
    expect(last.repo.headId).toBe('a2');
    expect(last.repo.messages.map((x) => x.message.id)).toEqual(['u1', 'a1', 'u2', 'a2']);
  });

  it('数不到第 N 条／序数非法＝cut:false 且 repo 原样（⛔ 硬截误杀整段历史）', () => {
    const repo = linear();
    for (const n of [4, 0, -1, 1.5, NaN]) {
      const out = truncateAtUserOrdinal(repo, n);
      expect(out.cut).toBe(false);
      expect(out.dropped).toBe(0);
      expect(out.repo).toBe(repo); // 原引用交回——⛔ 换壳假装动过
    }
  });

  it('别的分支不陪葬：切点后代整子树摘，侧支原样留', () => {
    // u1→a1→u2(尖) ，另从 a1 岔出旧分支 a1b
    const repo: ExportedMessageRepository = {
      headId: 'u2',
      messages: [
        m('u1', 'user', null),
        m('a1', 'assistant', 'u1'),
        m('u2', 'user', 'a1'),
        m('a1b', 'assistant', 'a1'),
      ],
    };
    const out = truncateAtUserOrdinal(repo, 2);
    expect(out.cut).toBe(true);
    expect(out.dropped).toBe(1); // 只有 u2
    expect(out.repo.headId).toBe('a1');
    expect(out.repo.messages.map((x) => x.message.id).sort()).toEqual(['a1', 'a1b', 'u1']);
  });

  it('userMessageCount：沿 head 链数 user（别的分支不算）', () => {
    expect(userMessageCount(linear())).toBe(3);
    expect(userMessageCount({ headId: null, messages: [] })).toBe(0);
    expect(userMessageCount(truncateAtUserOrdinal(linear(), 2).repo)).toBe(1);
  });
});

describe('消息编辑/重新生成的边界（#90）', () => {
  it('编辑与重新生成都保留目标消息自己的附件和引用，不抄输入框临时状态', () => {
    const attachment: CompleteAttachment = {
      id: 'agent-context:src/top.v',
      type: 'agent-context',
      name: 'src/top.v',
      status: { type: 'complete' },
      content: [{ type: 'data', name: 'agent-context', data: { path: 'src/top.v', kind: 'file' } }],
    };
    const source: ThreadUserMessage = {
      id: 'u2', createdAt: new Date(0), role: 'user',
      content: [{ type: 'text', text: 'original' }],
      attachments: [attachment],
      metadata: { custom: { quote: { text: 'quoted', messageId: 'a1' } } },
    };
    for (const text of ['edited', 'original']) {
      const append = branchAppendMessage(source, text, 'a1');
      expect(append.content).toEqual([{ type: 'text', text }]);
      expect(append.attachments).toBe(source.attachments);
      expect(append.metadata).toBe(source.metadata);
      expect(append.parentId).toBe('a1');
      expect(append.sourceId).toBe('u2');
      expect(append.startRun).toBe(true);
    }
    expect(source.content).toEqual([{ type: 'text', text: 'original' }]);
  });

  it('用户序号只沿当前 head 链；侧支与找不到都不冒领', () => {
    const repo: ExportedMessageRepository = {
      headId: 'a2',
      messages: [m('u1', 'user', null), m('a1', 'assistant', 'u1'), m('u2', 'user', 'a1'), m('a2', 'assistant', 'u2'), m('side-u', 'user', 'a1')],
    };
    expect(userOrdinalForMessage(repo, 'u1')).toBe(1);
    expect(userOrdinalForMessage(repo, 'u2')).toBe(2);
    expect(userOrdinalForMessage(repo, 'side-u')).toBeNull();
    expect(userOrdinalForMessage(repo, 'missing')).toBeNull();
  });

  it('重新生成找助手前面最近一条用户；孤儿助手没有目标', () => {
    expect(regenerationTarget(linear(), 'a2')).toEqual({ messageId: 'u2', ordinal: 2 });
    expect(regenerationTarget(linear(), 'a3')).toEqual({ messageId: 'u3', ordinal: 3 });
    expect(regenerationTarget(linear(), 'u2')).toBeNull();
    expect(regenerationTarget({ headId: 'a1', messages: [m('a1', 'assistant', null)] }, 'a1')).toBeNull();
  });

  it('branched 必须同时对上请求号、本地线程、旧模型会话、序数与新会话', () => {
    const request = { sessionId: 'branch-1', localThreadId: 'thread-a', ocSessionId: 'ses-old', userOrdinal: 2 };
    const ok = { type: 'branched', ...request, newOcSessionId: 'ses-new' };
    expect(branchEventBelongsToRequest(ok, request, 'branched')).toBe(true);
    for (const patch of [
      { sessionId: 'branch-late' }, { localThreadId: 'thread-b' }, { ocSessionId: 'ses-other' },
      { userOrdinal: 3 }, { newOcSessionId: '' }, { newOcSessionId: undefined }, { type: 'rewound' },
    ]) expect(branchEventBelongsToRequest({ ...ok, ...patch }, request, 'branched')).toBe(false);
  });

  it('branch 失败也只清发起那一枪；普通 error 不冒充分支失败', () => {
    const request = { sessionId: 'branch-1', localThreadId: 'thread-a', ocSessionId: 'ses-old', userOrdinal: 2 };
    const failed = { type: 'error', context: 'branch', ...request, message: 'busy' };
    expect(branchEventBelongsToRequest(failed, request, 'error')).toBe(true);
    expect(branchEventBelongsToRequest({ ...failed, sessionId: 'branch-2' }, request, 'error')).toBe(false);
    expect(branchEventBelongsToRequest({ ...failed, context: 'revert' }, request, 'error')).toBe(false);
  });
});
