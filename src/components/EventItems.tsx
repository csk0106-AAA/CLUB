"use client";

import { VisSwitch } from "./VisSwitch";
import { CalcField } from "./CalcField";
import { ActionNote } from "@/components/ActionNote";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { RowDelete } from "./RowDelete";
import { api, fmtDate, won } from "@/lib/client";
import { DateField } from "./DateField";
import { Popup } from "./Popup";
import { ScheduleBoard } from "./ScheduleBoard";
import { DragHandle, useDragSort } from "./DragSort";
import { fs } from "@/lib/fs";
import { readVisibility } from "@/lib/event-visibility";

type Kind = "schedule" | "prep" | "costs";
type Item = Record<string, string | number | boolean> & { id: string };
type Note = { tone: "bad" | "info"; text: string } | null;
// 준비목록·비용을 보는 사람: 관리자만 / 참석자(showX) / 모든 회원(showX + 미응답·불참에게도 공개 visibility[k])
type Who = "admin" | "attend" | "all" | "owner";
const WHO: { k: Who; l: string; d: string }[] = [
  { k: "admin", l: "관리자만", d: "회원 화면에는 보이지 않아요." },
  { k: "attend", l: "참석자", d: "참석한 회원의 일정 화면에 보여요(읽기만). 미응답·불참 회원에게는 잠겨 보여요." },
  { k: "all", l: "모든 회원", d: "공개 대상 회원 모두에게 보여요(읽기만). 참석하지 않은 회원도 봐요." },
  // 준비목록만: 담당 칸에 이름이 적힌 회원에게 자기 항목만
  { k: "owner", l: "담당자", d: "담당 칸에 이름이 적힌 회원에게 자기 항목만 보여요(읽기만). 참석 여부와 상관없어요." },
];
// 준비목록 담당·구매처 칸의 이름들(“홍길동, 김철수”처럼 여러 명이면 나눠서)
const names = (v: unknown) => String(v ?? "").split(/[,，·/]+/).map((x) => x.trim()).filter(Boolean);

const BLANK: Record<Kind, Record<string, string | number | boolean>> = {
  schedule: { at: "", title: "" },
  prep: { item: "", owner: "", done: false, category: "", price: 0, shop: "" },
  costs: { item: "", budget: 0, spent: 0, status: "예정", owner: "", memo: "" },
};
const TITLE: Record<Kind, string> = { schedule: "일정", prep: "준비 목록", costs: "비용" };

type FileMeta = { id: string; name: string; type: string; size: number; uploadedBy: string; createdAt: string };
const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

// 준비목록 파일: 올리기(여러 개), 목록, 내려받기, 지우기. 한 파일 4MB, 일정 하나에 20개까지.
function PrepFiles({ eventId, canEdit }: { eventId: string; canEdit: boolean }) {
  const base = `/api/admin/events/${eventId}/files`;
  const [files, setFiles] = useState<FileMeta[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Note>(null);
  const ref = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const r = await api<{ files: FileMeta[] }>(base);
    if (r.ok) setFiles(r.data.files);
    else setMsg({ tone: "bad", text: r.error });
  }, [base]);
  useEffect(() => {
    load();
  }, [load]);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setMsg(null);
    const fails: string[] = [];
    for (const f of Array.from(list)) {
      if (f.size > 4 * 1024 * 1024) { fails.push(`“${f.name}”: 4MB보다 커요.`); continue; }
      const fd = new FormData();
      fd.append("file", f, f.name);
      try {
        const r = await fetch(base, { method: "POST", body: fd });
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        if (!r.ok) fails.push(`“${f.name}”: ${j.error ?? "올리지 못했어요."}`);
      } catch {
        fails.push(`“${f.name}”: 연결이 불안정해요.`);
      }
    }
    setBusy(false);
    setMsg(fails.length ? { tone: "bad", text: fails.join(" ") } : { tone: "info", text: "파일을 올렸어요." });
    load();
  }
  async function remove(f: FileMeta) {
    if (!window.confirm(`“${f.name}” 파일을 지울까요?`)) return;
    const r = await api(`${base}/${f.id}`, { method: "DELETE" });
    setMsg(r.ok ? { tone: "info", text: "지웠어요." } : { tone: "bad", text: r.error });
    load();
  }

  return (
    <section className="card" aria-label="준비목록 파일" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <b className="grow" style={{ font: `700 ${fs(16)} var(--display)` }}>파일 {files ? `${files.length}개` : ""}</b>
        {canEdit && (
          <>
            <input ref={ref} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true"
              accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.hwp,.hwpx,.zip,.txt,.csv"
              onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
            <button className="mini" type="button" disabled={busy || (files?.length ?? 0) >= 20} onClick={() => ref.current?.click()}>{busy ? "올리는 중…" : "+ 파일 올리기"}</button>
          </>
        )}
      </div>
      <span className="small">사진·문서(pdf, 오피스, hwp, zip, txt)를 하나에 4MB까지, 일정 하나에 20개까지 올려요. 위 “보는 사람”이 참석자나 모든 회원이면 그 회원도, 담당자면 담당으로 이름이 적힌 회원만 내려받을 수 있어요.</span>
      <ActionNote msg={msg} />
      {files && files.length === 0 && <span className="small">아직 올린 파일이 없어요.</span>}
      {files && files.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {files.map((f) => (
            <li key={f.id} className="row" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
              <span className="grow" style={{ minWidth: 0 }}>
                <a href={`${base}/${f.id}`} download={f.name} style={{ overflowWrap: "anywhere", fontWeight: 600 }}>📎 {f.name}</a>
                <span className="small" style={{ display: "block" }}>{fmtSize(f.size)}{f.uploadedBy ? ` · ${f.uploadedBy}` : ""}{f.createdAt ? ` · ${fmtDate(f.createdAt)}` : ""}</span>
              </span>
              <a className="mini" href={`${base}/${f.id}`} download={f.name} style={{ textDecoration: "none" }} aria-label={`${f.name} 내려받기`}>내려받기</a>
              {canEdit && <button className="mini danger" type="button" onClick={() => remove(f)} aria-label={`${f.name} 지우기`}>삭제</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// 세부 일정 / 준비 목록 / 비용(예산과 집행). 같은 화면 틀로 세 가지를 다룬다.
// 일정은 회원에게 보이고, 준비 목록과 비용은 "보는 사람"으로 정한 회원만 본다.
//  onSaved: 일정 값(기본 회비 등)을 바꿨을 때 부모 화면이 일정을 다시 불러오게 한다
export function EventItems(props: { eventId: string; kind: Kind; canEdit: boolean; onSaved?: () => void }) {
  // 일정은 날짜별로 묶어 보여 주는 전용 화면을 쓴다.
  if (props.kind === "schedule") return <ScheduleBoard eventId={props.eventId} canEdit={props.canEdit} />;
  return <ItemsTable {...props} />;
}

// 준비물 칸: 글이 길면 세로로 늘어나 다 보이는 칸(줄바꿈은 넣지 않고 Enter 는 저장)
function GrowText({ value, onChange, onBlur, style, ...rest }: { value: string; onChange: (v: string) => void; onBlur?: () => void; style?: React.CSSProperties; id?: string; className?: string; disabled?: boolean; "aria-label"?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const fit = () => { const t = ref.current; if (!t) return; t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea ref={ref} rows={1} {...rest} value={value}
      style={{ ...style, resize: "none", overflow: "hidden", lineHeight: 1.45, paddingTop: 7, paddingBottom: 7, display: "block" }}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      onBlur={onBlur}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}

// 여러 개 고르는 거르기 칸: 누르면 체크 목록이 열린다(바깥을 누르거나 Esc 로 닫기). "" 값은 "(없음)"
function MultiPick({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false); // 화면 오른쪽 끝에 가까우면 목록을 오른쪽에 맞춘다
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = (v: string) => v || "(없음)";
  const text = !value.length ? `${label}전체` : value.length === 1 ? shown(value[0]) : `${shown(value[0])} 외 ${value.length - 1}`;
  return (
    <span ref={box} style={{ position: "relative", display: "inline-block" }}>
      <button type="button" className="field" aria-haspopup="true" aria-expanded={open} aria-label={`${label}으로 거르기`}
        onClick={() => { const r = box.current?.getBoundingClientRect(); setRight(!!r && r.left + 260 > window.innerWidth - 8); setOpen((o) => !o); }}
        style={{ width: "auto", minHeight: 36, fontSize: fs(13), padding: "0 10px", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontWeight: value.length ? 700 : 400, borderColor: value.length ? "var(--accent-edge, var(--line))" : undefined, whiteSpace: "nowrap", maxWidth: 200 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{text}</span><span aria-hidden="true" style={{ fontSize: fs(10) }}>▾</span>
      </button>
      {open && (
        <span role="group" aria-label={`${label} 고르기`}
          style={{ position: "absolute", zIndex: 30, top: "calc(100% + 4px)", ...(right ? { right: 0 } : { left: 0 }), minWidth: 180, maxWidth: 260, maxHeight: 280, overflowY: "auto", background: "var(--page)", border: "1px solid var(--line)", borderRadius: 12, boxShadow: "var(--shadow)", padding: 6, display: "flex", flexDirection: "column" }}>
          {options.map((o) => {
            const on = value.includes(o);
            return (
              <label key={o || "-"} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 38, padding: "0 8px", borderRadius: 8, cursor: "pointer", fontSize: fs(14) }}>
                <input type="checkbox" style={{ width: 18, height: 18 }} checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])} />
                <span style={{ overflowWrap: "anywhere" }}>{shown(o)}</span>
              </label>
            );
          })}
          {value.length > 0 && <button type="button" className="mini" style={{ marginTop: 4, alignSelf: "flex-end" }} onClick={() => onChange([])}>모두 풀기</button>}
        </span>
      )}
    </span>
  );
}

function ItemsTable({ eventId, kind, canEdit, onSaved }: { eventId: string; kind: Kind; canEdit: boolean; onSaved?: () => void }) {
  const base = `/api/admin/events/${eventId}/items/${kind}`;
  const [items, setItems] = useState<Item[] | null>(null);
  const [draft, setDraft] = useState<Record<string, Item>>({});
  const [add, setAdd] = useState<Record<string, string | number | boolean>>({ ...BLANK[kind] });
  const [note, setNote] = useState<Note>(null);
  const [attend, setAttend] = useState(0);
  const [support, setSupport] = useState(0); // 지원금 합계(회비 탭)
  const [income, setIncome] = useState(0); // 총회비 = 참석자 회비 합계 + 지원금
  // 비용 메모 보기·고치기 창(목록에는 메모 아이콘만)
  const [memoOf, setMemoOf] = useState<{ id: string; item: string; text: string } | null>(null);
  // 비용·준비목록 순서: ⠿ 손잡이를 끌어서(또는 방향키로) 바꾸고 바로 저장
  const ds = useDragSort(items ?? [], (next) => {
    setItems(next);
    api(base, { method: "PUT", body: { ids: next.map((x) => x.id) } }).then((r) => {
      if (!r.ok) { setNote({ tone: "bad", text: `순서를 저장하지 못했어요. ${r.error}` }); load(); }
    });
  });
  // 준비목록 모아 보기: 담당·구매처·완료로 거르기(거르는 중에는 끌어서 옮기기를 쉰다)
  const [fOwner, setFOwner] = useState<string[]>([]);
  const [fShop, setFShop] = useState<string[]>([]);
  const [fCat, setFCat] = useState<string[]>([]); // 비용 항목("" = 없음)
  const [fDone, setFDone] = useState<"" | "done" | "todo">(""); // 완료 / 미완료
  const filtered = kind === "prep" && !!(fOwner.length || fShop.length || fCat.length || fDone);
  const dragOn = kind !== "schedule" && canEdit && !filtered && (items?.length ?? 0) > 1;
  const [fee, setFee] = useState("");
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  // 준비목록·비용을 보는 사람(일정의 showPrep / showCosts + visibility의 prep / costs)
  const flag = kind === "prep" ? "showPrep" : "showCosts";
  const [who, setWho] = useState<Who | null>(null);
  const [whoBusy, setWhoBusy] = useState(false);
  const [whoSaved, setWhoSaved] = useState(false); // 저장한 뒤 잠깐 "저장됨 ✓"
  const whoTimer = useRef<number | undefined>(undefined);
  // 기본 회비로 정하기 결과는 그 버튼 옆에
  const [feeNote, setFeeNote] = useState<Note>(null);
  // 준비목록의 "비용 항목" 고르기용: 이 일정의 비용 항목 이름
  const [costNames, setCostNames] = useState<string[]>([]);
  // 바로 저장용: 줄별 마지막 저장 값, 다시 불러올 때 새로 맞출 줄
  const savedRef = useRef<Record<string, string>>({});
  const onlyRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ items: Item[] }>(base);
    if (!r.ok) return setNote({ tone: "bad", text: r.error });
    setItems(r.data.items);
    // 비용의 집행 칸은 "직접 적은 집행"(base)을 고친다(준비목록 연동분은 서버가 더한다)
    const fresh = Object.fromEntries(r.data.items.map((i) => [i.id, kind === "costs" && i.base !== undefined ? { ...i, spent: i.base } : { ...i }]));
    savedRef.current = Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, JSON.stringify(body(v))]));
    // 바로 저장한 뒤 다시 불러올 때는 저장한 줄만 새 값으로(다른 칸에 적던 내용은 그대로)
    const only = onlyRef.current;
    onlyRef.current = null;
    setDraft((cur) => (only && Object.keys(cur).length ? { ...Object.fromEntries(Object.keys(fresh).map((k) => [k, k === only ? fresh[k] : cur[k] ?? fresh[k]])) } : fresh));
    if (kind !== "schedule") {
      const ev = await api<{ event: Record<string, unknown> }>(`/api/admin/events/${eventId}`);
      if (ev.ok) {
        const sv = ev.data.event[kind === "prep" ? "showPrep" : "showCosts"];
        const vis = readVisibility(ev.data.event as { type?: string; visibility?: string })[kind === "prep" ? "prep" : "costs"];
        setWho(kind === "prep" && sv === "owner" ? "owner" : sv !== "true" ? "admin" : vis ? "all" : "attend");
      }
    }
    if (kind === "prep") {
      const c = await api<{ items: { item: string }[] }>(`/api/admin/events/${eventId}/items/costs`);
      if (c.ok) setCostNames([...new Set(c.data.items.map((x) => x.item.trim()).filter(Boolean))]);
    }
    if (kind === "costs") {
      const e = await api<{ event: { fee: string; feeRules?: { days: string; kind: string; position: string; amount: string }[]; supports?: { amount: string }[] }; rows: { answer: string; fee: string }[] }>(`/api/admin/events/${eventId}`);
      if (e.ok) {
        const going = e.data.rows.filter((x) => x.answer === "참석");
        setAttend(going.length);
        const sup = (e.data.event.supports ?? []).reduce((n, x) => n + (Number(x.amount) || 0), 0);
        setSupport(sup);
        // 총회비 = 참석자 회비 합계 + 지원금(회비 탭의 총 예산과 같다)
        setIncome(going.reduce((n, x) => n + (Number(x.fee) || 0), 0) + sup);
        // 현재 기본 회비 = 모두 "전체"인 회비 줄 금액(예전 fee 값이 남아 있으면 그 값)
        const all = (e.data.event.feeRules ?? []).find((x) => !x.days && !x.kind && !x.position);
        setFee(all?.amount ?? e.data.event.fee);
      }
    }
  }, [base, kind, eventId]);
  useEffect(() => {
    load();
  }, [load]);

  const set = (id: string, k: string, v: string | number | boolean) => setDraft((d) => ({ ...d, [id]: { ...d[id], [k]: v } }));
  const body = (x: Record<string, unknown>) => {
    const { id: _id, ...rest } = x;
    void _id;
    return rest;
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const r = await api(base, { body: add });
    if (!r.ok) return setErr(r.error);
    setNote({ tone: "info", text: "추가했어요." });
    setAdd({ ...BLANK[kind] });
    setOpen(false);
    load();
  }
  // 바로 저장: 칸에서 나가거나(입력) 고르면(선택) 바뀐 줄만 저장한다("저장" 버튼 없음)
  async function save(id: string, patch?: Record<string, string | number | boolean>) {
    const next = { ...draft[id], ...patch };
    if (patch) setDraft((d) => ({ ...d, [id]: next as Item }));
    if (JSON.stringify(body(next)) === savedRef.current[id]) return;
    if (!String(next.item ?? "x").trim()) return setNote({ tone: "bad", text: `${kind === "prep" ? "준비물" : "항목"} 이름을 적어 주세요.` });
    const r = await api(`${base}/${id}`, { method: "PATCH", body: body(next) });
    if (!r.ok) return setNote({ tone: "bad", text: r.error });
    savedRef.current[id] = JSON.stringify(body(next));
    onlyRef.current = id;
    load();
  }
  async function toggle(id: string, done: boolean) {
    const r = await api(`${base}/${id}`, { method: "PATCH", body: { ...body(draft[id]), done } });
    if (!r.ok) setNote({ tone: "bad", text: r.error });
    onlyRef.current = id;
    load();
  }
  async function saveMemo() {
    if (!memoOf) return;
    const r = await api(`${base}/${memoOf.id}`, { method: "PATCH", body: { ...body(draft[memoOf.id]), memo: memoOf.text } });
    setNote(r.ok ? { tone: "info", text: "메모를 저장했어요." } : { tone: "bad", text: r.error });
    if (r.ok) setMemoOf(null);
    load();
  }
  // 보는 사람 바꾸기: showX 와 visibility[k] 를 한 번에 저장(회원 알림은 가지 않는다)
  async function setAudience(next: Who) {
    if (who === null || next === who) return;
    const prev = who;
    setWho(next);
    setWhoBusy(true);
    setWhoSaved(false);
    const r = await api(`/api/admin/events/${eventId}`, { method: "PATCH", body: { [flag]: next === "owner" ? "owner" : next !== "admin", visibility: { [kind === "prep" ? "prep" : "costs"]: next === "all" } } });
    setWhoBusy(false);
    if (!r.ok) {
      setWho(prev);
      return setNote({ tone: "bad", text: `${TITLE[kind]} 보는 사람을 저장하지 못했어요. ${r.error}` });
    }
    setWhoSaved(true);
    window.clearTimeout(whoTimer.current);
    whoTimer.current = window.setTimeout(() => setWhoSaved(false), 2500);
  }
  async function remove(id: string) {
    if (!window.confirm("지울까요?")) return;
    const r = await api(`${base}/${id}`, { method: "DELETE" });
    setNote(r.ok ? { tone: "info", text: "지웠어요." } : { tone: "bad", text: r.error });
    load();
  }

  // 제안 금액을 "모두 전체"인 회비 줄(모든 회원의 기본 회비)로 정한다. 다른 조건 줄은 그대로 둔다.
  async function applyFee(v: number) {
    setFeeNote(null);
    const cur = await api<{ event: { fee: string; feeRules: { days: string; kind: string; position: string; amount: string }[] } }>(`/api/admin/events/${eventId}`);
    if (!cur.ok) return setFeeNote({ tone: "bad", text: cur.error });
    const rules = cur.data.event.feeRules ?? [];
    const isAll = (x: { days: string; kind: string; position: string }) => !x.days && !x.kind && !x.position;
    const next = rules.some(isAll)
      ? rules.map((x) => (isAll(x) ? { ...x, amount: String(v) } : x))
      : [...rules, { days: "", kind: "", position: "", amount: String(v) }];
    const r = await api(`/api/admin/events/${eventId}`, { method: "PATCH", body: { feeRules: next, fee: "" } });
    setFeeNote(r.ok ? { tone: "info", text: `기본 회비(“전체” 줄)를 ${won(v)}으로 정했어요. 조건별 줄이 있으면 그 금액이 먼저예요.` } : { tone: "bad", text: r.error });
    load();
    // 회비 탭의 "회비 저장"이 옛 회비 줄로 덮어쓰지 않게 부모 화면도 다시 불러온다
    if (r.ok) onSaved?.();
  }

  if (!items) return note ? <div className="msg bad" role="alert">{note.text}</div> : <p className="small">불러오는 중이에요…</p>;

  const ownerOpts = [...new Set(items.flatMap((i) => names(i.owner)))].sort((a, b) => a.localeCompare(b, "ko"));
  const shopOpts = [...new Set(items.flatMap((i) => names(i.shop)))].sort((a, b) => a.localeCompare(b, "ko"));
  const catOpts = [...new Set(items.map((i) => String(i.category ?? "").trim()))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b, "ko")));
  // 같은 칸에서 여러 개 고르면 그중 하나라도(또는), 다른 칸끼리는 모두 맞는 것(그리고)
  const anyOf = (pick: string[], have: string[]) => !pick.length || pick.some((p) => have.includes(p));
  const shown = filtered ? items.filter((i) => anyOf(fOwner, names(i.owner)) && anyOf(fShop, names(i.shop)) && anyOf(fCat, [String(i.category ?? "").trim()]) && (!fDone || Boolean(i.done) === (fDone === "done"))) : items;
  const totalBudget = kind === "costs" ? items.reduce((n, i) => n + Number(i.budget), 0) : 0;
  const totalSpent = kind === "costs" ? items.reduce((n, i) => n + Number(i.spent), 0) : 0;
  // 1인 회비 제안: (예산 합계 - 지원금)을 참석 인원으로 나누고 천 원 단위로 올린다.
  const need = Math.max(0, totalBudget - support);
  const suggest = attend > 0 ? Math.ceil(need / attend / 1000) * 1000 : 0;
  // 비용 목록 칸: 위 요약과 어울리게 작은 글씨
  const cs = { minHeight: 36, fontSize: fs(13), padding: "0 8px" } as const;
  // 보는 사람(준비목록·비용 공통): 관리자만 / 참석자 / 모든 회원 세 칸. 누르면 바로 저장
  const whoBox = kind !== "schedule" && who !== null ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <span id={`who-${kind}-l`} className="small" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>보는 사람</span>
        <div className="seg" role="group" aria-labelledby={`who-${kind}-l`}>
          {WHO.filter((x) => x.k !== "owner" || kind === "prep").map((x) => (
            <button key={x.k} type="button" aria-pressed={who === x.k} disabled={!canEdit || whoBusy} onClick={() => setAudience(x.k)} style={{ minHeight: 36, padding: "0 12px" }}>{x.l}</button>
          ))}
        </div>
        <span className="small" role="status" style={{ color: "var(--green-t)", fontWeight: 700 }}>{whoSaved ? "저장됨 ✓" : ""}</span>
      </div>
      <span className="small" style={{ fontSize: fs(12) }}>{WHO.find((x) => x.k === who)?.d} 누르면 바로 저장돼요.</span>
    </div>
  ) : null;

  return (
    <>
      {note && <div className={`msg ${note.tone}`} role={note.tone === "bad" ? "alert" : "status"}>{note.text}</div>}
      {kind === "schedule" && (
        <div className="row" style={{ gap: 6, justifyContent: "space-between", flexWrap: "wrap" }}>
          <span className="small">여기에 적은 일정은 참석자의 일정 화면에 보여요.</span>
          <span className="row" style={{ gap: 6 }}><VisSwitch eventId={eventId} k="schedule" canEdit={canEdit} inline /></span>
        </div>
      )}
      {kind === "costs" && (
        // 비용: 요약 카드 위 한 줄 "1인 회비 제안 ○원 [기본 회비로 정하기]"
        <span className="row" style={{ gap: 4, flexWrap: "wrap", minWidth: 0, whiteSpace: "nowrap" }} title={support ? `(예산 합계 - 지원금) ÷ 참석 ${attend}명` : `예산 합계 ÷ 참석 ${attend}명`}>
          <span className="small" style={{ fontSize: fs(12) }}>1인 회비 제안</span>
          <b className="num" style={{ color: "var(--blue-t)", fontSize: fs(13) }}>{suggest ? won(suggest) : "-"}</b>
          {canEdit && suggest > 0 && <button className="mini" type="button" style={{ minHeight: 28, padding: "0 6px", fontSize: fs(11), whiteSpace: "nowrap" }} onClick={() => applyFee(suggest)}>기본 회비로 정하기</button>}
          {feeNote && <span className="small" role={feeNote.tone === "bad" ? "alert" : "status"} style={{ whiteSpace: "normal", fontSize: fs(12), fontWeight: 600, color: feeNote.tone === "bad" ? "var(--red-t)" : "var(--green-t)" }}>{feeNote.tone === "info" ? "✓ " : ""}{feeNote.text}</span>}
        </span>
      )}
      {kind === "prep" && <span className="small" style={{ fontSize: fs(12) }}>끝낸 것은 체크해 주세요. “비용 항목”을 고르면 완료 체크된 준비물의 가격이 같은 이름의 비용 항목 집행 금액에 더해져요. ⠿ 손잡이를 끌어서 순서를 바꿀 수 있어요.</span>}

      {kind === "costs" && (
        // 요약: 한 카드에 작게. 1줄 예산 합계 · 집행 합계 / 2줄 총회비-예산합계 · 총회비-집행합계
        // (총회비 = 참석자 회비 합계 + 지원금, 회비 탭의 "총 예산")
        <section className="card" aria-label="비용 요약" style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12 }}>
          <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "6px 12px", fontSize: fs(13) }}>
            {([
              ["예산 합계", totalBudget, false],
              ["집행 합계", totalSpent, false],
              ["총회비-예산합계", income - totalBudget, true],
              ["총회비-집행합계", income - totalSpent, true],
            ] as const).map(([k, v, signed]) => (
              <div key={k} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "0 6px", borderBottom: "1px solid var(--line)", paddingBottom: 4 }}
                title={signed ? `총회비 ${won(income)}(참석자 회비 + 지원금) - ${k.includes("예산") ? "예산" : "집행"} 합계` : undefined}>
                <dt className="small" style={{ margin: 0, whiteSpace: "nowrap", fontSize: fs(12) }}>{k}</dt>
                <dd className="num" style={{ margin: "0 0 0 auto", fontWeight: 700, whiteSpace: "nowrap", color: signed ? (v < 0 ? "var(--red-t)" : "var(--green-t)") : undefined }}>{won(v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {/* 비용 목록 바로 위 한 줄: 왼쪽 "보는 사람" · 오른쪽 + 비용 추가(준비목록과 같은 배치) */}
      {kind === "costs" && (
        <div className="row" style={{ gap: 6, justifyContent: "space-between", flexWrap: "wrap", alignItems: "flex-start" }}>
          {whoBox ?? <span />}
          {canEdit && <button className="btn" type="button" aria-haspopup="dialog" style={{ width: "auto", flex: "none", minHeight: 36, padding: "0 12px", fontSize: fs(13) }} onClick={() => { setErr(""); setOpen(true); }}>+ 비용 추가</button>}
        </div>
      )}

      {/* 준비목록: 한 줄에 왼쪽 "보는 사람" · 오른쪽 "+ 준비 목록 추가"(비용과 같은 모양) */}
      {kind === "prep" && (whoBox || canEdit) && (
        <div className="row" style={{ gap: 6, justifyContent: "space-between", flexWrap: "wrap", alignItems: "flex-start" }}>
          {whoBox ?? <span />}
          {canEdit && <button className="btn" type="button" aria-haspopup="dialog" style={{ width: "auto", minHeight: 36, padding: "0 12px", fontSize: fs(13) }} onClick={() => { setErr(""); setOpen(true); }}>+ 준비 목록 추가</button>}
        </div>
      )}
      {kind === "prep" && items.length > 0 && (
        // 모아 보기: 담당·비용 항목·구매처(여러 개 고르기)·완료로 거르면 그 항목만, 개수와 가격 합계
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="small" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>모아 보기</span>
          {ownerOpts.length > 0 && <MultiPick label="담당" options={ownerOpts} value={fOwner} onChange={setFOwner} />}
          {catOpts.some(Boolean) && <MultiPick label="비용" options={catOpts} value={fCat} onChange={setFCat} />}
          {shopOpts.length > 0 && <MultiPick label="구매처" options={shopOpts} value={fShop} onChange={setFShop} />}
          <select aria-label="완료로 거르기" className="field" style={{ width: "auto", minHeight: 36, fontSize: fs(13), padding: "0 8px" }} value={fDone} onChange={(e) => setFDone(e.target.value as "" | "done" | "todo")}>
            <option value="">완료전체</option>
            <option value="todo">미완료</option>
            <option value="done">완료</option>
          </select>
          {filtered && (
            <>
              <span className="small" role="status" style={{ fontSize: fs(12) }}>
                {shown.length}개 · 가격 합계 <b className="num" style={{ color: "var(--blue-t)" }}>{won(shown.reduce((n, i) => n + (Number(i.price) || 0), 0))}</b>
                {" "}(남은 것 {shown.filter((i) => !i.done).length}개)
              </span>
              <button className="mini" type="button" style={{ minHeight: 32 }} onClick={() => { setFOwner([]); setFShop([]); setFCat([]); setFDone(""); }}>전체 보기</button>
            </>
          )}
        </div>
      )}
      {filtered && shown.length === 0 && <div className="msg info">고른 조건에 맞는 준비물이 없어요.</div>}
      {items.length === 0 && <div className="msg info">아직 {TITLE[kind]} 항목이 없어요. “+ {TITLE[kind]} 추가”로 넣어 주세요.</div>}
      <div className="tblw">
        <table className="tbl compact stack" style={{ minWidth: kind === "costs" ? 680 : kind === "prep" ? 660 : 520 }}>
          <thead>
            <tr>
              {kind === "schedule" && <><th>일시</th><th>내용</th></>}
              {kind === "prep" && <>{dragOn && <th style={{ width: 44 }}><span className="sr-only">순서</span></th>}<th>완료</th><th>비용 항목</th><th>준비물</th><th>가격(원)</th><th>담당</th><th>구매처</th></>}
              {kind === "costs" && <>{dragOn && <th style={{ width: 44 }}><span className="sr-only">순서</span></th>}<th>항목</th><th>예산(원)</th><th>집행(원)</th><th>담당</th><th>메모</th></>}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i, idx) => {
              const d = draft[i.id] ?? i;
              const row = dragOn ? ds.item(idx) : null;
              return (
                <tr key={i.id} ref={row?.ref} style={row?.style}>
                  {dragOn && <td data-label="" style={{ padding: "0 2px" }}><DragHandle plain {...ds.handle(idx, String(i.item))} /></td>}
                  {kind === "schedule" && (
                    <>
                      <td><DateField mode="datetime" ariaLabel="일시" style={{ minWidth: 230 }} inputStyle={{ minHeight: 44 }} value={String(d.at)} disabled={!canEdit} onChange={(v) => set(i.id, "at", v)} /></td>
                      <td><input aria-label="내용" className="field" style={{ minHeight: 42 }} value={String(d.title)} disabled={!canEdit} onChange={(e) => set(i.id, "title", e.target.value)} /></td>
                    </>
                  )}
                  {kind === "prep" && (
                    <>
                      <td className="center" data-label="완료"><input aria-label="완료" type="checkbox" style={{ width: 20, height: 20 }} checked={Boolean(i.done)} disabled={!canEdit} onChange={(e) => toggle(i.id, e.target.checked)} /></td>
                      <td className="nar o1" data-label="비용 항목">
                        <select aria-label="비용 항목" className="field" style={{ ...cs, width: 110 }} value={String(d.category ?? "")} disabled={!canEdit} onChange={(e) => save(i.id, { category: e.target.value })}>
                          <option value="">(없음)</option>
                          {[...new Set([...costNames, ...(d.category ? [String(d.category)] : [])])].map((n) => <option key={n} value={n}>{n}{costNames.includes(n) ? "" : " (비용에 없음)"}</option>)}
                        </select>
                      </td>
                      <td className="wide o3" data-label="준비물"><GrowText aria-label="준비물" className="field" style={{ ...cs, minWidth: 120, textDecoration: i.done ? "line-through" : undefined }} value={String(d.item)} disabled={!canEdit} onChange={(v) => set(i.id, "item", v)} onBlur={() => save(i.id)} /></td>
                      <td className="nar o2" data-label="가격(원)"><CalcField aria-label="가격" className="field num" style={{ ...cs, width: 100 }} value={Number(d.price ?? 0)} formula={String(d.priceExpr ?? "")} negative disabled={!canEdit} onChange={(n) => set(i.id, "price", n)} onCommit={(n, f) => save(i.id, { price: n, priceExpr: f })} /></td>
                      <td className="nar o4" data-label="담당"><input aria-label="담당" className="field" style={{ ...cs, width: 120 }} value={String(d.owner)} disabled={!canEdit} onChange={(e) => set(i.id, "owner", e.target.value)} onBlur={() => save(i.id)} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} /></td>
                      <td className="nar o5" data-label="구매처"><input aria-label="구매처" className="field" style={{ ...cs, width: 110 }} value={String(d.shop ?? "")} disabled={!canEdit} onChange={(e) => set(i.id, "shop", e.target.value)} onBlur={() => save(i.id)} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} /></td>
                    </>
                  )}
                  {kind === "costs" && (
                    <>
                      <td className={dragOn ? "main" : "wide"} data-label="항목"><input aria-label="항목" className="field" style={{ ...cs, minWidth: 130 }} value={String(d.item)} disabled={!canEdit} onChange={(e) => set(i.id, "item", e.target.value)} onBlur={() => save(i.id)} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} /></td>
                      <td data-label="예산(원)"><CalcField aria-label="예산" className="field num" style={{ ...cs, width: 110 }} value={Number(d.budget) || 0} formula={String(d.budgetExpr ?? "")} disabled={!canEdit} onChange={(n) => set(i.id, "budget", n)} onCommit={(n, f) => save(i.id, { budget: n, budgetExpr: f })} /></td>
                      <td data-label="집행(원)">
                        {/* 집행 칸에는 합계(직접 적은 집행 + 준비목록에서 완료된 같은 항목 가격)를 보여 준다.
                            고치면 준비목록 합계를 뺀 나머지를 "직접 적은 집행"으로 저장한다. */}
                        {(() => {
                          const ps = Number(i.prepSum) || 0;
                          return (
                            <CalcField aria-label="집행" className="field num" style={{ ...cs, width: 110 }} value={(Number(d.spent) || 0) + ps} formula={String(d.spentExpr ?? "")} disabled={!canEdit}
                              title={ps ? `준비목록에서 넘어온 ${won(ps)} 포함 (=3*5 처럼 계산식도 돼요)` : undefined}
                              onChange={(n) => set(i.id, "spent", Math.max(0, n - ps))} onCommit={(n, f) => save(i.id, { spent: Math.max(0, n - ps), spentExpr: f })} />
                          );
                        })()}
                      </td>
                      <td data-label="담당"><input aria-label="담당" className="field" style={{ ...cs, width: 90 }} value={String(d.owner)} disabled={!canEdit} onChange={(e) => set(i.id, "owner", e.target.value)} onBlur={() => save(i.id)} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} /></td>
                      <td className="center" data-label="메모">
                        {/* 메모는 아이콘만: 누르면 창에서 보고 고친다(메모가 있으면 진하게) */}
                        <button type="button" className="mini" title={i.memo ? "메모 보기" : "메모 쓰기"} aria-label={`${String(i.item)} 메모${i.memo ? " 보기" : " 쓰기"}`}
                          style={{ minHeight: 40, width: 44, padding: 0, justifyContent: "center", color: i.memo ? "var(--blue-t)" : "var(--sub)", opacity: i.memo || canEdit ? 1 : 0.4 }}
                          disabled={!i.memo && !canEdit}
                          onClick={() => setMemoOf({ id: i.id, item: String(i.item), text: String(i.memo ?? "") })}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill={i.memo ? "currentColor" : "none"} fillOpacity={i.memo ? 0.15 : 0} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /><path d="M8 13h8M8 17h5" />
                          </svg>
                        </button>
                      </td>
                    </>
                  )}
                  <td className="act o6" data-label="" style={{ whiteSpace: "nowrap" }}>
                    {canEdit && <RowDelete label={`${String(i.item ?? i.title ?? "")} 삭제`.trim()} onClick={() => remove(i.id)} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <>
        {/* "+ 비용 추가"·"+ 준비 목록 추가"는 목록 바로 위 오른쪽에 있다 */}
        <Popup id={`item-new-${kind}`} title={`${TITLE[kind]} 추가`} open={open} onClose={() => setOpen(false)} dirty={JSON.stringify(add) !== JSON.stringify(BLANK[kind])}>
        <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {err && <div className="msg bad" role="alert">{err}</div>}
          <div className="grid2">
            {kind === "schedule" && (
              <>
                <div><label className="l" htmlFor="n-at">일시</label><DateField id="n-at" mode="datetime" value={String(add.at)} onChange={(v) => setAdd({ ...add, at: v })} /></div>
                <div><label className="l" htmlFor="n-title">내용</label><input id="n-title" className="field" value={String(add.title)} onChange={(e) => setAdd({ ...add, title: e.target.value })} /></div>
              </>
            )}
            {kind === "prep" && (
              <>
                <div>
                  <label className="l" htmlFor="n-cat">비용 항목 (선택)</label>
                  <select id="n-cat" className="field" value={String(add.category ?? "")} onChange={(e) => setAdd({ ...add, category: e.target.value })}>
                    <option value="">(없음)</option>
                    {costNames.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div><label className="l" htmlFor="n-item">준비물</label><GrowText id="n-item" className="field" value={String(add.item)} onChange={(v) => setAdd({ ...add, item: v })} /></div>
                <div><label className="l" htmlFor="n-price">가격(원)</label><CalcField id="n-price" className="field" value={Number(add.price ?? 0)} formula={String(add.priceExpr ?? "")} negative onChange={(n, f) => setAdd((a) => ({ ...a, price: n, priceExpr: f }))} /></div>
                <div><label className="l" htmlFor="n-owner">담당</label><input id="n-owner" className="field" value={String(add.owner)} onChange={(e) => setAdd({ ...add, owner: e.target.value })} /></div>
                <div><label className="l" htmlFor="n-shop">구매처</label><input id="n-shop" className="field" value={String(add.shop ?? "")} onChange={(e) => setAdd({ ...add, shop: e.target.value })} /></div>
              </>
            )}
            {kind === "costs" && (
              <>
                <div><label className="l" htmlFor="n-item">항목</label><input id="n-item" className="field" value={String(add.item)} onChange={(e) => setAdd({ ...add, item: e.target.value })} /></div>
                <div><label className="l" htmlFor="n-bud">예산(원)</label><CalcField id="n-bud" className="field" value={Number(add.budget) || 0} formula={String(add.budgetExpr ?? "")} onChange={(n, f) => setAdd((a) => ({ ...a, budget: n, budgetExpr: f }))} /></div>
                <div><label className="l" htmlFor="n-sp">집행(원)</label><CalcField id="n-sp" className="field" value={Number(add.spent) || 0} formula={String(add.spentExpr ?? "")} onChange={(n, f) => setAdd((a) => ({ ...a, spent: n, spentExpr: f }))} /></div>
                <div><label className="l" htmlFor="n-own">담당</label><input id="n-own" className="field" value={String(add.owner)} onChange={(e) => setAdd({ ...add, owner: e.target.value })} /></div>
              </>
            )}
          </div>
          {kind === "costs" && (
            <div>
              <label className="l" htmlFor="n-memo">메모 (선택)</label>
              <textarea id="n-memo" className="field" rows={3} maxLength={1000} style={{ padding: 10, lineHeight: 1.5, resize: "vertical" }}
                placeholder="예) 영수증은 총무에게, 계약금 30% 선입금" value={String(add.memo ?? "")} onChange={(e) => setAdd({ ...add, memo: e.target.value })} />
            </div>
          )}
          <button className="btn" type="submit" style={{ width: "auto", alignSelf: "flex-start", minHeight: 48, fontSize: fs(15) }}>추가</button>
        </form>
        </Popup>
        </>
      )}
      {kind === "prep" && <PrepFiles eventId={eventId} canEdit={canEdit} />}
      {kind === "costs" && (
        <Popup id="cost-memo" width={460} title={memoOf ? `메모 · ${memoOf.item}` : "메모"} open={!!memoOf} onClose={() => setMemoOf(null)}
          dirty={!!memoOf && memoOf.text !== String(items.find((x) => x.id === memoOf.id)?.memo ?? "")}
          footer={canEdit ? (
            <div className="row" style={{ gap: 8, width: "100%" }}>
              <button className="btn" type="button" style={{ flex: 1 }} onClick={saveMemo}>저장</button>
              <button className="btn white" type="button" style={{ flex: 1 }} onClick={() => setMemoOf(null)}>닫기</button>
            </div>
          ) : undefined}>
          {memoOf && (canEdit ? (
            <textarea className="field" aria-label="메모" rows={6} maxLength={1000} style={{ padding: 10, lineHeight: 1.6, resize: "vertical", width: "100%" }}
              value={memoOf.text} onChange={(e) => setMemoOf({ ...memoOf, text: e.target.value })} />
          ) : (
            <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6 }}>{memoOf.text}</p>
          ))}
        </Popup>
      )}
    </>
  );
}
