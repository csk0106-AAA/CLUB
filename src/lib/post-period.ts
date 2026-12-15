// 게시 기간: postFrom ~ postUntil(둘 다 비면 계속 게시). 기간 밖이면 게시판·알림에 보이지 않고, 관리자 › 게시글관리에서만 본다.
import { kstTime } from "./kst-time";
export type PeriodRow = { postFrom?: string; postUntil?: string; hidden?: string };
const t = (s?: string) => kstTime(s); // 시간대 없는 값은 한국 시간
// hidden: 작성자나 관리자가 "게시글 내리기"로 내린 글(기간보다 먼저 본다)
export function postStatus(p: PeriodRow, now = Date.now()): "live" | "before" | "ended" | "hidden" {
  if (p.hidden === "true") return "hidden";
  const f = t(p.postFrom), u = t(p.postUntil);
  if (!Number.isNaN(f) && now < f) return "before";
  if (!Number.isNaN(u) && now > u) return "ended";
  return "live";
}
export const postLive = (p: PeriodRow, now = Date.now()) => postStatus(p, now) === "live";
