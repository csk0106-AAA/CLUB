import { NextResponse } from "next/server";
import { z } from "zod";
import { bad } from "@/lib/api";
import { getStore } from "@/lib/store";
import { canHide, canSee, findPost, forbid, getMe } from "../../_lib/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

// 게시글 내리기·다시 올리기: 게시 기간과 상관없이 회원 게시판·홈·알림에서 뺀다(지우지 않는다).
//  내린 글은 작성자·편집자·게시글 관리자만 보고, 관리자 › 게시글관리에 "내림"으로 보인다.
const body = z.object({ hidden: z.boolean() });

export async function POST(req: Request, ctx: Ctx) {
  const m = await getMe();
  if ("err" in m) return m.err;
  const p = await findPost((await ctx.params).id);
  if (!p || !(canSee(m.me, p) || m.me.manage)) return bad("글을 찾을 수 없어요.", 404);
  if (!canHide(m.me, p)) return forbid("작성자나 게시글 관리자만 내리거나 다시 올릴 수 있어요.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("요청을 확인해 주세요.");
  // updatedAt 은 바꾸지 않는다(내용을 고친 게 아니라 "수정됨" 알림이 가지 않게)
  await (await getStore()).update("Posts", p.id, { hidden: parsed.data.hidden ? "true" : "" });
  return NextResponse.json({ ok: true, hidden: parsed.data.hidden });
}
