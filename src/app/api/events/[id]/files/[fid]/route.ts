import { bad, guard } from "@/lib/api";
import { lockedFor as visLocked } from "@/lib/event-visibility";
import { eventVisible } from "@/lib/audience";
import { fileResponse } from "@/lib/event-files";
import { getStore } from "@/lib/store";
import { canPreviewEvent } from "@/lib/event-preview";
import { isPrepOwner } from "@/lib/items";

export const dynamic = "force-dynamic";

// 회원이 준비목록 파일 내려받기: 일정이 보이고, 관리자가 준비목록을 "회원에게 보이기"로 켠 경우만
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; fid: string }> }) {
  const g = await guard();
  if ("err" in g) return g.err;
  const { id, fid } = await ctx.params;
  const s = await getStore();
  const [events, members, one] = await Promise.all([s.list("Events"), s.list("Members"), s.get("EventFiles", fid)]);
  const files = one ? [one] : [];
  const me = members.find((m) => m.id === g.s.mid);
  const e = events.find((x) => x.id === id && eventVisible(x, me ?? g.s.mid));
  if (!e || (e.showPrep !== "true" && e.showPrep !== "owner")) return bad("파일을 찾을 수 없어요.", 404);
  // "담당자" 모드: 준비목록 담당으로 이름이 적힌 회원만(관리하는 사람은 미리보기로)
  if (e.showPrep === "owner") {
    const mine = (await s.list("EventPrep")).some((x) => x.eventId === id && isPrepOwner(x.owner, me?.name));
    if (!mine && !(await canPreviewEvent(e, me, g.s.mid))) return bad("파일을 찾을 수 없어요.", 404);
  } else if (visLocked(e, false).includes("prep")) {
    // 준비목록이 미응답·불참에게 닫혀 있으면 참석한 회원만(lib/event-visibility.ts)
    const going = (await s.list("EventApplies")).some((x) => x.eventId === id && x.memberId === g.s.mid && x.answer === "참석");
    if (!going && !(await canPreviewEvent(e, me, g.s.mid))) return bad("파일을 찾을 수 없어요.", 404);
  }
  const r = files.find((x) => x.id === fid && x.eventId === id);
  if (!r) return bad("파일을 찾을 수 없어요.", 404);
  return fileResponse(r);
}
