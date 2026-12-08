/**
 * Agent 地基线·批②第二块：**检查点回滚坞**（AIPanel 状态行的第三颗控件）。
 *
 * 每条用户消息＝一颗检查点（Rust agent_oc::run 在发话前落：git 影子罩代码面——agent 的
 * edit/write 与 bash(sys.exec) 的副作用都在网里；名册记 .vv/agent-checkpoints.json）。
 * 这里放三档回退（CodeBuddy 公开语义）：仅会话／仅代码／两者。
 *
 * 链路（⛔ 造第三套通道——全走既有件）：
 *  · 名册＝desktopInvoke('agent_oc_checkpoints')（tauri command 面，与审批的 agent_oc_reply 同族）；
 *  · 回退＝desktopInvoke('agent_oc_rewind', {id, mode})；
 *  · 落定＝op:agent 的 rewound 事件（onAgentEvent 现成订阅面）：userOrdinal→本线程真截枝
 *    （checkpointRewind.ts 纯逻辑），code→读数上屏，codeError→⚠ 留住（⛔ 静默——会话已退
 *    而代码没盖回是必须喊出来的半失败）。
 * 纪律：只在本坞消费 rewound（run 流的 applyAgentEvent 认不出它＝静默落过，两张脸不打架）；
 *       回滚在途一轮才听事件（⛔ 陈年老事件截错枝）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { useLocalRuntime } from '@assistant-ui/react';
import { bridgeStatus, desktopInvoke } from '../lib/host/desktop';
import { onAgentEvent } from '../lib/host/agentHost';
import { checkpointEventBelongsToConversation, truncateAtUserOrdinal, type TruncateOut } from './checkpointRewind';
import { aiThreadStorage, subscribeAiThreadReset, type AiThreadSessionBinding } from './threadStore';
import { CheckpointInbox, type CheckpointView } from './CheckpointInbox';
import { checkpointFace } from './checkpointFace';
import { useTransientNote } from '../hooks/useTransientNote';
import { t } from '../i18n';
import { errorText } from './errorText';

type Mode = 'session' | 'code' | 'both';
type Runtime = ReturnType<typeof useLocalRuntime>;
type CheckpointBinding = Pick<AiThreadSessionBinding, 'sessionMode' | 'ocSessionId'> & { localThreadId: string };
type PendingRewind = { id: number; mode: Mode; timer: ReturnType<typeof setTimeout>; finalTimer?: ReturnType<typeof setTimeout>; timedOut?: boolean; binding: CheckpointBinding };

export function CheckpointDock({ runtime, onBusyChange, blocked = false }: { runtime: Runtime; onBusyChange(busy: boolean): void; blocked?: boolean }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [list, setList] = useState<CheckpointView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { note, flashNote, holdNote } = useTransientNote();
  // 在途回滚（只有它在场才听 rewound——⛔ 把陈年事件当成我这枪的落定去截枝）
  const pending = useRef<PendingRewind | null>(null);

  const bindingNow = useCallback(async (): Promise<CheckpointBinding> => {
    const localThreadId = aiThreadStorage.scopeId;
    return await aiThreadStorage.getSessionBinding(localThreadId)
      ?? { localThreadId, sessionMode: 'latest' };
  }, []);

  const pull = useCallback(async () => {
    const binding = await bindingNow();
    try {
      // root 由 status 现问（批②第三块：sidecar 没起时名册也要读得到——Rust 按这根读盘）
      const st = await bridgeStatus();
      const root = st?.projectRoot ?? '';
      const rows = await desktopInvoke<CheckpointView[]>('agent_oc_checkpoints', {
        root,
        sessionMode: binding.sessionMode,
        ...(binding.ocSessionId ? { ocSessionId: binding.ocSessionId } : {}),
      });
      if (aiThreadStorage.scopeId !== binding.localThreadId) return;
      setList(Array.isArray(rows) ? rows : []);
      setErr(null);
    } catch (e) {
      if (aiThreadStorage.scopeId !== binding.localThreadId) return;
      setList(null);
      setErr(errorText(e));
    }
  }, [bindingNow]);

  const openDialog = useCallback(() => {
    if (blocked) return;
    setOpen(true);
    setList(null);
    setErr(null);
    void pull();
  }, [pull, blocked]);
  // R667z：收起钮一按就卸载，焦点会掉回 body；键盘用户得从面板头重新 Tab。
  // 收起后把焦点交回触发器（同一颗「回滚」），动线不丢。
  const closeDialog = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  // R589（A）：`list` 此前**只在点开坞那一刻**拉（上面那颗 openDialog）——于是触发器永远无从报「这一档
  // 有几颗／最新是哪颗」，真窗量到它就剩两个字：`text="回滚"`、`aria-label=null`、高 19px（同面板钮高
  // 22/21/25/26＝全场唯一低于 21 的一颗，`.tmpbuild/r589-base.log` 的 base/heightHist）。
  // 补三条**现成**事件面让名册在静置期也在场：挂载一次＋换档（`subscribeAiThreadReset`，那颗本坞此前没用）
  // ＋一轮收尾（`onAgentEvent` 的 done/error，与下面那颗 rewound 同一个 Set 扇出册）。
  // ⛔ 轮询（同 AIPanel:545 那句纪律：事件驱动）；⛔ 新通道（全走既有 invoke/订阅面）。
  // 语义口径：本轮新记的那颗在 run 前就落盘，故 done/error 收尾一拉＝数与屏同步；轮在途报上一拍的真数
  // （那一刻回滚本就被 `blocked` 拦住，⛔ 拿假数填空）。拉失败＝`list` 留 null＝触发器不报数、
  // title 照实说「名册还没拿到」（⛔ 把「没问到」说成「0 颗」）。
  useEffect(() => {
    void pull();
    const offReset = subscribeAiThreadReset(() => { void pull(); });
    const offAgent = onAgentEvent((e) => { if (e.type === 'done' || e.type === 'error') void pull(); });
    return () => { offReset(); offAgent(); };
  }, [pull]);

  /** 事件收口：rewound（落定）与 error(context=revert)（失败）——都只在在途枪名下记账。 */
  useEffect(() => {
    const off = onAgentEvent((e) => {
      const p = pending.current;
      if (!p) return;
      if (!checkpointEventBelongsToConversation(e, p.binding, aiThreadStorage.scopeId)) return;
      if (e.type === 'rewound') {
        // F20（15 号档甲·超时）：落定以事件为准——rewound 带 cpId（对账：他枪/迟到他枪
        // 不冒领；cpId 缺席＝旧 sidecar 形状照收——对账是加固不是新门槛）。迟到也收：
        // 旧形 15s 假警报撤 pending 后 rewound 到＝被丢（线程不截枝、屏幕与 server 分叉、
        // 后续回滚 userOrdinal 对账错位）。
        if (typeof e.cpId === 'number' && e.cpId !== p.id) return;
        clearTimeout(p.timer);
        if (p.finalTimer) clearTimeout(p.finalTimer);
        pending.current = null;
        setBusyId(null);
        onBusyChange(false);
        // 会话档：线程真截枝（模型记住的与屏幕看见的必须同一段——⛔ 两张皮）
        const ordinalKnown = typeof e.userOrdinal === 'number' && e.userOrdinal >= 1;
        let screenCut = false;
        if (ordinalKnown) {
          try {
            const out: TruncateOut = truncateAtUserOrdinal(runtime.thread.export(), e.userOrdinal!);
            if (out.cut) {
              screenCut = true;
              runtime.thread.import(out.repo);
              // 批②第三块：截枝穿透到盘上——runtime 会不会为我们的 import 补发 history delete
              // 属它的内部裁量⛔ 赌；全量重写一遍存档（赌输了＝刷新后剪掉的消息回魂）。
              // R497 36§1：saveNow async 化——void 前缀＝有意漂浮（root 解析完自会落盘）。
              void aiThreadStorage.saveNow(out.repo);
            }
          } catch (err) {
            // 本地截枝失败不能把整个完成事件处理器炸掉——否则 busy 永远不放、迟到结果也接不住。
            holdNote(`⚠ ${t('本地会话截枝失败：{msg}', { msg: errorText(err).slice(0, 200) })}`);
          }
        }
        if (e.codeError) {
          holdNote(`⚠ ${t('会话已回退，但代码文件没恢复：{msg}', { msg: e.codeError.slice(0, 200) })}`);
        } else if (!ordinalKnown) {
          // UI-85：旧 sidecar/异常事件没带 userOrdinal——本地线程没截枝，不能报“成功”。
          holdNote(t('⚠ 服务端会话已回退，但完成事件没有带本地截枝位置；本地历史没有改动。可重试或重新打开面板核对。'));
        } else if (!screenCut) {
          holdNote(`⚠ ${t('服务端会话已回退，但本地会话找不到第 {n} 条用户消息，历史没有改动；代码文件已按返回结果处理。', { n: e.userOrdinal ?? 0 })}`);
        } else if (e.code) {
          flashNote(t('已回滚到第 {id} 号检查点：会话退到第 {n} 条消息前；代码盖回 {r} 颗档、摘掉 {m} 颗新建档。', {
            id: p.id, n: e.userOrdinal ?? 0, r: e.code.restored, m: e.code.removed,
          }));
        } else {
          flashNote(t('已回滚到第 {id} 号检查点：会话退到第 {n} 条消息前（代码文件没动）。', { id: p.id, n: e.userOrdinal ?? 0 }));
        }
        void pull();
      } else if (e.type === 'error' && e.context === 'revert') {
        clearTimeout(p.timer);
        if (p.finalTimer) clearTimeout(p.finalTimer);
        pending.current = null;
        setBusyId(null);
        onBusyChange(false);
        holdNote(`⚠ ${errorText(e.message || t('会话回滚失败'))}`);
      }
    });
    return off;
  }, [runtime, pending, flashNote, holdNote, pull, onBusyChange]);

  const rewind = useCallback(async (id: number, mode: Mode) => {
    if (blocked) {
      holdNote(`⚠ ${t('回滚或分支处理中，请等当前操作完成。')}`);
      return;
    }
    // 在跑的那轮不许撞回滚（server 会以 SessionBusyError 拒——前端先拦一句人话，错误面更干净）
    if (runtime.thread.getState().isRunning) {
      holdNote(`⚠ ${t('这一轮还在跑——先等它收尾或按停止，再来回滚。')}`);
      return;
    }
    setBusyId(id);
    onBusyChange(true);
    let request: PendingRewind | null = null;
    try {
      const binding = await bindingNow();
      if (aiThreadStorage.scopeId !== binding.localThreadId) {
        setBusyId(null);
        onBusyChange(false);
        return;
      }
      // root 随行（批②第三块：sidecar 没起时 Rust 也能按根读盘/现场拉起续会话）
      const st = await bridgeStatus();
      if (aiThreadStorage.scopeId !== binding.localThreadId) {
        setBusyId(null);
        onBusyChange(false);
        return;
      }
      const root = st?.projectRoot ?? '';
      if (mode !== 'code') {
        // 先挂在途枪再发命令：Rust 返回与 sidecar 的 rewound 事件可能同拍到达，⛔ 等 Promise 后才记账。
        const timer = setTimeout(() => {
          if (pending.current === request) {
            holdNote(`⚠ ${t('会话回滚 15 秒还没完成——还在等（回滚慢不代表失败，完成后会自动更新）。')}`);
          }
        }, 15000);
        // UI-24：最终超时——事件彻底丢失时不能永久占着 checkpointBusy；到点释放 UI 互斥，
        // 留 pending 继续接迟到的 rewound（迟到的结果仍会截枝，不会白等）。
        const finalTimer = setTimeout(() => {
          if (pending.current !== request || !request) return;
          request.timedOut = true;
          setBusyId(null);
          onBusyChange(false);
          holdNote(`⚠ ${t('会话回滚超过 2 分钟仍未收到完成事件——结果未确认，可重试；若完成事件稍后到达会自动更新。')}`);
        }, 120000);
        request = { id, mode, timer, finalTimer, binding };
        pending.current = request;
      }
      const msg = await desktopInvoke<string>('agent_oc_rewind', {
        root,
        id,
        mode,
        localThreadId: binding.localThreadId,
        sessionMode: binding.sessionMode,
        ...(binding.ocSessionId ? { ocSessionId: binding.ocSessionId } : {}),
      });
      if (mode === 'code') {
        // 仅代码＝同步恢复（rewound 事件随后只带读数上屏——本坞不当在途枪等它）
        flashNote(typeof msg === 'string' && msg ? msg : t('代码已回滚。'));
        setBusyId(null);
        onBusyChange(false);
        void pull();
        return;
      }
      if (pending.current !== request) return;
      if (typeof msg === 'string' && msg) flashNote(msg);
    } catch (e) {
      if (request) {
        clearTimeout(request.timer);
        if (request.finalTimer) clearTimeout(request.finalTimer);
        if (pending.current === request) pending.current = null;
      }
      setBusyId(null);
      onBusyChange(false);
      holdNote(`⚠ ${errorText(e)}`);
    }
  }, [runtime, flashNote, holdNote, pull, bindingNow, onBusyChange, blocked]);

  // 那张脸该说什么，住在 `checkpointFace.ts`（纯函数＋单测真判，同 `checkpointRewind.ts` 的分工）；
  // 这里只负责把它画上去＋盯住那颗 19px 的矮（真窗：同排钮高 22/21/25/26，只有它低于 21）。
  const face = checkpointFace(list, err, blocked);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-workbench-ai-checkpoints
        aria-expanded={open}
        aria-controls={open ? 'vv-cp-inbox' : undefined}
        aria-label={face.aria}
        aria-disabled={blocked || undefined}
        onClick={openDialog}
        title={face.title}
        style={{
          // R589（A）：`minHeight`＋`boxSizing:'border-box'`＝补齐那一颗 19px 的矮——⛔ 顺手改字号，
          // 只把可点高度抬到同排尺（改前真窗 h=19）。R628：21→24＝全窗点击目标地板换代（幕 r628-sweep）。
          flex: 'none', alignSelf: 'flex-end', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 6px',
          minHeight: 24, boxSizing: 'border-box',
          fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)',
          border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: blocked ? 'default' : 'pointer', opacity: blocked ? 0.45 : 1, fontFamily: 'inherit',
        }}
      >
        <span className="codicon codicon-history" aria-hidden="true" style={{ fontSize: 12 }} />
        {face.text}
      </button>
      {open && (
        <CheckpointInbox
          list={list}
          err={err}
          busyId={busyId}
          note={note}
          onRewind={rewind}
          onRetry={() => { setList(null); setErr(null); void pull(); }}
          onClose={closeDialog}
        />
      )}
    </>
  );
}
