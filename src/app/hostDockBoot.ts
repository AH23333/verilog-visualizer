/**
 * 桌面宿主 boot 聚合（解耦刀2：原住 desktop.ts 模块尾的五颗 install 搬进这颗）。
 *
 * 病：desktop.ts（vvh 桥层）模块尾 import 并即装四颗消费层模块（approvalClient/
 * statusDock/notice/ideOpenDock）——桥层反向依赖消费层造出**真环**（depgraph 实测
 * 2 环坐实：desktop↔approvalClient、desktop↔statusDock）。原纪律「模块加载即装・
 * ⛔ 调用方各自记得 install」没错（漏装＝那条线上 agent 写面永远等不到人），错的
 * 是纪律住错了家：收口≠废除——集中此颗 import・集中此颗装，三窗 main 各显式接一次
 * （app/canvas/doc），漏装面由接线钉＋反钉看住（boot 没接＝桥不加载＝当场红，比
 * 藏在桥层副作用里更可审计）。
 *
 * 纪律迁移对照（原文随迁注释在本函数体内）：
 *  - R163-C 审批浮卡（vvh 桥+桌面 RPC 两路问询同一张卡，⛔ 第三套审批 UI）
 *  - Agent 地基线批① opencode permission 同装（应答走 agent_oc_reply command 面）
 *  - R195 姿态角标（"我在哪颗壳、闸账在不在场"上屏，§4#15 收口）
 *  - §2.3 第二梯队 工程外写成功非阻塞提示（⛔ 只写日志不提示＝用户拍板）
 *  - §2.3 第二梯队 13/13 compile.compileAndShow ideOpen 推送→ideBus 换格
 */
import { installApprovalDock, installOcApprovalDock } from '../lib/host/approvalClient';
import { installStatusDock } from '../lib/host/statusDock';
import { installNoticeIngress } from './notice';
import { installIdeOpenIngress } from './ideOpenDock';

export function installHostDocks(): void {
  // R163-C：桌面壳审批浮卡——桥加载完即装（审批该看得见）。
  // ⛔ 让调用方各自记得 install：漏一处＝那条线上 agent 的写面永远等不到人
  //（fail-closed 超时拒，安全但没人知道为什么）——现由 boot 一颗 + 三窗接线钉兜底。
  installApprovalDock();
  // Agent 地基线（批①）：opencode 的 permission 问询同装——**同一张浮卡**（⛔ 第三套审批 UI），
  // 应答走 agent_oc_reply command（tauri command 面，与 RPC 名册分家＝desktopInvoke 立项规矩）。
  installOcApprovalDock();
  // R195：姿态角标同装（左下角一行小字——"我在哪颗壳、闸账在不在场"上屏，§4#15 收口）。
  installStatusDock();
  // §2.3 第二梯队（权限对齐批）：工程外写成功的非阻塞提示同装——与审批浮卡同一条装载纪律
  //（漏一处＝那条窗上工程外落笔只有账没有声，用户拍板⛔ 只写日志不提示）。
  installNoticeIngress();
  // §2.3 第二梯队 13/13：compile.compileAndShow 的 ideOpen 推送同装（桥臂 emit → 这里 → ideBus 换格）。
  installIdeOpenIngress();
}
