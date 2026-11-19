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
import { truncateAtUserOrdinal, type TruncateOut } from './checkpointRewind';
import { aiThreadStorage } from './threadStore';
import { CheckpointDialog, type CheckpointView } from './CheckpointDialog';
import { useTransientNote } from '../hooks/useTransientNote';
import { t } from '../i18n';

type Mode = 'session' | 'code' | 'both';
type Runtime = ReturnType<typeof useLocalRuntime>;

export function CheckpointDock({ runtime }: { runtime: Runtime }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<CheckpointView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { note, flashNote, holdNote } = useTransientNote();
  // 在途回滚（只有它在场才听 rewound——⛔ 把陈年事件当成我这枪的落定去截枝）
  const pending = useRef<{ id: number; mode: Mode; timer: ReturnType<typeof setTimeout> } | null>(null);

  const pull = useCallback(async () => {
    try {
      // root 由 status 现问（批②第三块：sidecar 没起时名册也要读得到——Rust 按这根读盘）
      const st = await bridgeStatus();
      const root = st?.projectRoot ?? '';
      const rows = await desktopInvoke<CheckpointView[]>('agent_oc_checkpoints', { root });
      setList(Array.isArray(rows) ? rows : []);
      setErr(null);
    } catch (e) {
      setList(null);
      setErr(String((e as Error)?.message || e));
    }
  }, []);

  const openDialog = useCallback(() => {
    setOpen(true);
    setList(null);
    setErr(null);
    void pull();
  }, [pull]);

  /** 事件收口：rewound（落定）与 error(context=revert)（失败）——都只在在途枪名下记账。 */
  useEffect(() => {
    const off = onAgentEvent((e) => {
      const p = pending.current;
      if (!p) return;
      if (e.type === 'rewound') {
        // F20（15 号档甲·超时）：落定以事件为准——rewound 带 cpId（对账：他枪/迟到他枪
        // 不冒领；cpId 缺席＝旧 sidecar 形状照收——对账是加固不是新门槛）。迟到也收：
        // 旧形 15s 假警报撤 pending 后 rewound 到＝被丢（线程不截枝、屏幕与 server 分叉、
        // 后续回滚 userOrdinal 对账错位）。
        if (typeof e.cpId === 'number' && e.cpId !== p.id) return;
        clearTimeout(p.timer);
        pending.current = null;
        setBusyId(null);
        // 会话档：线程真截枝（模型记住的与屏幕看见的必须同一段——⛔ 两张皮）
        if (typeof e.userOrdinal === 'number' && e.userOrdinal >= 1) {
          const out: TruncateOut = truncateAtUserOrdinal(runtime.thread.export(), e.userOrdinal);
          if (out.cut) {
            runtime.thread.import(out.repo);
            // 批②第三块：截枝穿透到盘上——runtime 会不会为我们的 import 补发 history delete
            // 属它的内部裁量⛔ 赌；全量重写一遍存档（赌输了＝刷新后剪掉的消息回魂）。
            // R497 36§1：saveNow async 化——void 前缀＝有意漂浮（root 解析完自会落盘）。
            void aiThreadStorage.saveNow(out.repo);
          }
        }
        if (e.codeError) {
          holdNote(`⚠ ${t('会话已回退，但代码面没盖回来：{msg}', { msg: e.codeError.slice(0, 200) })}`);
        } else if (e.code) {
          flashNote(t('已回滚到第 {id} 号检查点：会话退到第 {n} 条消息前；代码盖回 {r} 颗档、摘掉 {m} 颗新建档。', {
            id: p.id, n: e.userOrdinal ?? 0, r: e.code.restored, m: e.code.removed,
          }));
        } else {
          flashNote(t('已回滚到第 {id} 号检查点：会话退到第 {n} 条消息前（代码面没动）。', { id: p.id, n: e.userOrdinal ?? 0 }));
        }
        void pull();
      } else if (e.type === 'error' && e.context === 'revert') {
        clearTimeout(p.timer);
        pending.current = null;
        setBusyId(null);
        holdNote(`⚠ ${e.message ?? t('会话回滚失败')}`);
      }
    });
    return off;
  }, [runtime, pending, flashNote, holdNote, pull]);

  const rewind = useCallback(async (id: number, mode: Mode) => {
    // 在跑的那轮不许撞回滚（server 会以 SessionBusyError 拒——前端先拦一句人话，错误面更干净）
    if (runtime.thread.getState().isRunning) {
      holdNote(`⚠ ${t('这一轮还在跑——先等它收尾或按停止，再来回滚。')}`);
      return;
    }
    setBusyId(id);
    try {
      // root 随行（批②第三块：sidecar 没起时 Rust 也能按根读盘/现场拉起续会话）
      const st = await bridgeStatus();
      const root = st?.projectRoot ?? '';
      const msg = await desktopInvoke<string>('agent_oc_rewind', { root, id, mode });
      if (mode === 'code') {
        // 仅代码＝同步恢复（rewound 事件随后只带读数上屏——本坞不当在途枪等它）
        flashNote(typeof msg === 'string' && msg ? msg : t('代码已回滚。'));
        setBusyId(null);
        void pull();
        return;
      }
      // 会话档＝异步（sidecar POST revert → rewound 事件收口）；15s 没落定＝喊一声（⛔ 无声）。
      // F20（15 号档甲·超时）：只喊——pending/busyId 都不撤（落定以事件为准：大会话 revert
      // >15s 是慢不是死；旧形假警报定负＋迟到 rewound 被丢＝屏幕与 server 分叉的起手式）。
      const timer = setTimeout(() => {
        if (pending.current?.id === id) {
          holdNote(`⚠ ${t('会话回滚 15 秒还没落定——还在等（慢回滚不是失败，落定以事件为准）。')}`);
        }
      }, 15000);
      pending.current = { id, mode, timer };
      if (typeof msg === 'string' && msg) flashNote(msg);
    } catch (e) {
      setBusyId(null);
      holdNote(`⚠ ${String((e as Error)?.message || e)}`);
    }
  }, [runtime, flashNote, holdNote, pull]);

  return (
    <>
      <button
        data-workbench-ai-checkpoints
        onClick={openDialog}
        title={t('检查点回滚：每条消息前自动记一颗（代码 git 影子＋会话上下文），三档回退')}
        style={{
          flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 6px',
          fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)',
          border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit',
        }}
      >
        <span className="codicon codicon-history" style={{ fontSize: 12 }} />
        {t('回滚')}
      </button>
      {open && (
        <CheckpointDialog
          list={list}
          err={err}
          busyId={busyId}
          note={note}
          onRewind={rewind}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
