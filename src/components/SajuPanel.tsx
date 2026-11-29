"use client";

import { useEffect, useState } from "react";
import { api, fmtDate } from "@/lib/client";
import { DateField } from "./DateField";
import { Mascot } from "./Mascot";
import { fs } from "@/lib/fs";

export type SajuInfo = {
  gender: string; calendar: "solar" | "lunar"; leap: boolean; date: string; time: string | null; solarDate: string;
  pillars: { label: string; ganZhi: string; ko: string; wuxing: string; tenGod: string }[];
  dayMaster: string; elements: Record<string, number>; daeun: { age: number; ganZhi: string; ko: string }[];
};
// readingStatus: "" 고르기 전 / skipped / part1·part2 만드는 중(세 번에 나누어 만든다) / done. canRedo: 다시 받을 수 있는지(모임설정 "한 번만")
export type Reading = { readingStatus: string; readingMd: string; traitsMd: string; traitsShown: boolean; sajuInfo?: SajuInfo | null; canRedo?: boolean };

const ymd = (iso: string) => fmtDate(iso);
const WX_COLOR: Record<string, string> = { 목: "var(--wx-wood)", 화: "var(--wx-fire)", 토: "var(--wx-earth)", 금: "var(--wx-metal)", 수: "var(--wx-water)" };

// 생애주기 풀이 첫머리: 내가 입력한 정보와 사주 원국(본인에게만 보인다)
export function SajuInfoView({ info }: { info: SajuInfo }) {
  // 전통 표기 순서: 오른쪽부터 년·월·일·시 → 화면에는 시·일·월·년 순으로 왼쪽부터
  const cols = [...info.pillars].reverse();
  return (
    <div className="card" style={{ background: "var(--soft)", display: "flex", flexDirection: "column", gap: 10 }}>
      <b style={{ font: `700 ${fs(17)} var(--display)` }}>내가 입력한 정보</b>
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: fs(15) }}>
        <span className="small">성별</span><b>{info.gender}</b>
        <span className="small">생년월일</span>
        <b>
          {info.calendar === "lunar" ? "음력" : "양력"} {ymd(info.date)}{info.leap ? " (윤달)" : ""}
          {info.calendar === "lunar" && <span className="small" style={{ fontWeight: 500 }}> · 양력 {ymd(info.solarDate)}</span>}
        </b>
        <span className="small">태어난 시간</span><b>{info.time ?? "모름 (시주 없이 풀이)"}</b>
      </div>
      <b style={{ font: `700 ${fs(17)} var(--display)`, marginTop: 4 }}>사주 원국</b>
      <div className="tblw" style={{ background: "var(--card)" }}>
        <table className="tbl" style={{ minWidth: 0, textAlign: "center" }}>
          <thead><tr>{cols.map((p) => <th key={p.label} style={{ textAlign: "center" }}>{p.label}</th>)}</tr></thead>
          <tbody>
            <tr>{cols.map((p) => <td key={p.label}><div style={{ font: `700 ${fs(22)} var(--display)` }}>{p.ganZhi}</div><div className="small">{p.ko}</div></td>)}</tr>
            <tr>{cols.map((p) => (
              <td key={p.label} className="small">
                {p.wuxing.split("").map((w, i) => <span key={i} style={{ color: WX_COLOR[w] ?? "inherit", fontWeight: 700 }}>{w}</span>)}
                <div>{p.tenGod}</div>
              </td>
            ))}</tr>
          </tbody>
        </table>
      </div>
      <div className="small">
        일간(나): <b>{info.dayMaster}</b> · 오행 분포: {Object.entries(info.elements).map(([k, v]) => `${k} ${v}`).join(", ")}
      </div>
      {info.daeun.length > 0 && (
        <div className="small">대운: {info.daeun.map((d) => `${d.age}세 ${d.ko}`).join(" · ")}</div>
      )}
    </div>
  );
}

// 마크다운을 간단히 보여 준다(# 제목, - 목록, 빈 줄 문단).
export function Md({ text }: { text: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, lineHeight: 1.75 }}>
      {text.split("\n").map((line, i) => {
        const t = line.trim();
        if (!t) return <div key={i} style={{ height: 4 }} />;
        // 제목은 크게·굵게 구분: ## 큰 제목(아래 줄), ### 중간 제목, **한 줄 전체** 소제목
        if (/^#{1,2}\s/.test(t)) return <b key={i} style={{ display: "block", font: `800 ${fs(21)}/1.4 var(--display)`, marginTop: 18, paddingBottom: 6, borderBottom: "2px solid var(--line)" }}>{t.replace(/^#+\s*/, "").replace(/\*\*/g, "")}</b>;
        if (/^#{3,}\s/.test(t)) return <b key={i} style={{ display: "block", font: `800 ${fs(18)}/1.45 var(--display)`, marginTop: 12 }}>{t.replace(/^#+\s*/, "").replace(/\*\*/g, "")}</b>;
        if (/^\*\*[^*]+\*\*:?$/.test(t)) return <b key={i} style={{ display: "block", fontSize: fs(16), fontWeight: 800, marginTop: 6 }}>{t.replace(/\*\*/g, "")}</b>;
        if (/^[-*·]\s/.test(t)) return <div key={i} style={{ paddingLeft: 14, textIndent: -10 }}>· {t.replace(/^[-*·]\s*/, "").replace(/\*\*/g, "")}</div>;
        return <p key={i} style={{ margin: 0 }}>{t.replace(/\*\*/g, "")}</p>;
      })}
    </div>
  );
}

// 나만 보는 생애주기 풀이를 내 기기로 내려받는다(.txt). 서버를 거치지 않고 화면에 있는 내용으로 만든다.
export function downloadReading(info: SajuInfo | null | undefined, md: string) {
  const lines: string[] = ["나의 생애주기 명리 풀이", ""];
  if (info) {
    lines.push(
      "[내가 입력한 정보]",
      `성별: ${info.gender}`,
      `생년월일: ${info.calendar === "lunar" ? "음력" : "양력"} ${ymd(info.date)}${info.leap ? " (윤달)" : ""}${info.calendar === "lunar" ? ` / 양력 ${ymd(info.solarDate)}` : ""}`,
      `태어난 시간: ${info.time ?? "모름"}`,
      "",
      "[사주 원국]",
      ...info.pillars.map((p) => `${p.label}: ${p.ganZhi}(${p.ko}) · 오행 ${p.wuxing} · ${p.tenGod}`),
      `일간(나): ${info.dayMaster}`,
      `오행 분포: ${Object.entries(info.elements).map(([k, v]) => `${k} ${v}`).join(", ")}`,
      `대운: ${info.daeun.map((d) => `${d.age}세 ${d.ko}`).join(" · ")}`,
      "",
      "[풀이]",
    );
  }
  lines.push(md.replace(/\*\*/g, ""));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `나의-명리-풀이-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// 나만 보는 풀이를 PDF 로: 새 창에 인쇄용으로 열고 바로 인쇄 창을 띄운다(“PDF로 저장”을 고르면 된다). 서버를 거치지 않는다.
//  제목(##·###·**한 줄**)은 크게·굵게 구분한다.
export function printReading(info: SajuInfo | null | undefined, md: string) {
  const w = window.open("", "_blank");
  if (!w) { window.alert("새 창이 막혔어요. 브라우저에서 이 사이트의 팝업을 허용해 주세요."); return; }
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const head: string[] = [];
  if (info) {
    head.push(
      `<h2>내가 입력한 정보</h2>`,
      `<p>성별: ${esc(info.gender)}</p>`,
      `<p>생년월일: ${info.calendar === "lunar" ? "음력" : "양력"} ${esc(ymd(info.date))}${info.leap ? " (윤달)" : ""}${info.calendar === "lunar" ? ` / 양력 ${esc(ymd(info.solarDate))}` : ""}</p>`,
      `<p>태어난 시간: ${esc(info.time ?? "모름")}</p>`,
      `<h2>사주 원국</h2>`,
      ...info.pillars.map((p) => `<p>${esc(`${p.label}: ${p.ganZhi}(${p.ko}) · 오행 ${p.wuxing} · ${p.tenGod}`)}</p>`),
      `<p>일간(나): ${esc(info.dayMaster)}</p>`,
      `<p>오행 분포: ${esc(Object.entries(info.elements).map(([k, v]) => `${k} ${v}`).join(", "))}</p>`,
      `<p>대운: ${esc(info.daeun.map((d) => `${d.age}세 ${d.ko}`).join(" · "))}</p>`,
    );
  }
  const body = md.split("\n").map((line) => {
    const t = line.trim();
    if (!t) return "";
    const plain = esc(t.replace(/^#+\s*/, "").replace(/\*\*/g, ""));
    if (/^#{1,2}\s/.test(t)) return `<h2>${plain}</h2>`;
    if (/^#{3,}\s/.test(t)) return `<h3>${plain}</h3>`;
    if (/^\*\*[^*]+\*\*:?$/.test(t)) return `<h4>${plain}</h4>`;
    if (/^[-*·]\s/.test(t)) return `<p class="li">· ${esc(t.replace(/^[-*·]\s*/, "").replace(/\*\*/g, ""))}</p>`;
    return `<p>${plain}</p>`;
  }).join("");
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>나의 생애주기 명리 풀이</title>
<style>
@page { size: A4; margin: 18mm; }
body { margin: 0; padding: 24px 18px; color: #111; background: #fff; font: 15px/1.8 "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; }
.page { max-width: 720px; margin: 0 auto; }
h1 { font-size: 26px; font-weight: 800; margin: 0 0 4px; }
.sub { color: #555; font-size: 13px; margin: 0 0 18px; }
h2 { font-size: 21px; font-weight: 800; margin: 26px 0 10px; padding-bottom: 6px; border-bottom: 2px solid #222; break-after: avoid; }
h3 { font-size: 18px; font-weight: 800; margin: 18px 0 6px; break-after: avoid; }
h4 { font-size: 16px; font-weight: 800; margin: 12px 0 2px; break-after: avoid; }
p { margin: 3px 0; } p.li { padding-left: 14px; text-indent: -10px; }
.tools { display: flex; justify-content: flex-end; margin-bottom: 12px; }
.tools button { font: 700 14px sans-serif; padding: 8px 16px; border-radius: 8px; border: 1px solid #333; background: #333; color: #fff; cursor: pointer; }
@media print { body { padding: 0; } .tools { display: none; } }
</style></head><body><div class="page">
<div class="tools"><button type="button" onclick="window.print()">PDF로 저장 · 인쇄</button></div>
<h1>나의 생애주기 명리 풀이</h1><p class="sub">나만 보는 풀이예요. 인쇄 창에서 “PDF로 저장”을 고르면 파일로 저장돼요.</p>
${head.join("")}${info ? "<h2>풀이</h2>" : ""}${body}
</div><script>setTimeout(function(){ window.print(); }, 400);</script></body></html>`);
  w.document.close();
}

// 입력 정보를 보관하기 전에 만든 풀이
export function OldReadingNote() {
  return <div className="msg info">이 풀이는 입력 정보를 보관하기 전에 만들어져서 성별과 생년월일을 보여 줄 수 없어요. “정보 다시 넣고 새로 풀이”를 누르면 첫머리에 함께 보여요.</div>;
}

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

// 명리학 풀이(선택). 인터뷰 마지막 단계에서 "사주 보기 / 사주 안 보기"를 고르고, 보기를 고르면 정보를 넣는다.
// base: 서버 주소(소개 작성 활동은 /api/who/[aid]/reading, 그 밖의 활동은 /api/saju/[aid] — components/ActivitySaju.tsx)
export function SajuPanel({ aid, r, canWrite, published = false, onChanged, base }: {
  aid: string; r: Reading; canWrite: boolean; published?: boolean; onChanged: () => Promise<void>; base?: string;
}) {
  const [form, setForm] = useState(false);
  const [gender, setGender] = useState<"남" | "여" | "">("");
  const [calendar, setCalendar] = useState<"solar" | "lunar">("solar");
  const [leap, setLeap] = useState(false);
  const [date, setDate] = useState("");
  const [timeKnown, setTimeKnown] = useState(true);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [step, setStep] = useState(0); // 만드는 중인 단계(1~3), 0 이면 아님
  const url = base ?? `/api/who/${aid}/reading`;
  const canRedo = r.canRedo !== false;
  // 회원정보의 성별(있으면 확인만, 없으면 양식에서 고른다)
  const [memberGender, setMemberGender] = useState("");
  useEffect(() => {
    if (form) api<{ gender: string }>("/api/me").then((m) => m.ok && setMemberGender(m.data.gender));
  }, [form]);

  async function call(method: string, body?: unknown) {
    setBusy(true);
    setErr("");
    const res = await api(url, { method, body });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error);
      return false;
    }
    await onChanged();
    return true;
  }

  // 풀이는 세 번에 나누어 만든다: ① 원국 설명·공개 글 ② 대운 10년 흐름 ③ 주제별 풀이. from: 시작 단계(이어서 만들 때 2·3)
  async function run(from: 1 | 2 | 3, first?: unknown) {
    setBusy(true);
    setErr("");
    for (let p = from; p <= 3; p++) {
      setStep(p);
      const res = await api<{ readingStatus: string }>(url, { method: "POST", body: p === 1 ? first : { part: p } });
      if (!res.ok) {
        setErr(res.error);
        setBusy(false);
        setStep(0);
        await onChanged();
        return false;
      }
    }
    setBusy(false);
    setStep(0);
    await onChanged();
    return true;
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(1, {
      ...(memberGender ? {} : { gender }), // 회원정보에 성별이 있으면 서버가 그 값을 쓴다
      calendar, leap: calendar === "lunar" && leap, date, time: timeKnown ? time : null,
    });
    if (ok) {
      setForm(false);
      setDate("");
      setTime("");
    }
  }
  const STEP_TEXT = ["", "원국과 오행, 성격·성향을 풀이하고 있어요", "대운 10년 흐름을 풀이하고 있어요", "성격·관계·건강·일·재물을 풀이하고 있어요"];
  const progress = step > 0 && (
    <div className="msg info" role="status">명리 풀이를 만들고 있어요 ({step}/3) · {STEP_TEXT[step]}. 단계마다 1분에서 3분쯤 걸려요. 이 화면을 닫지 말아 주세요.</div>
  );

  const ready = (memberGender || gender) && /^\d{4}-\d{2}-\d{2}$/.test(date) && (!timeKnown || /^\d{2}:\d{2}$/.test(time));

  const formView = (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="fb info">
        <span className="ic" aria-hidden="true">i</span>
        <div>
          <b>이렇게 쓰여요</b>
          <span className="t">
            소개 페이지 맨 끝에는 <u>명리학으로 본 성격과 성향</u>만 실려요
            {published ? "(소개가 이미 공개돼 있어서, 만든 뒤 읽어 보고 직접 “소개 페이지에 싣기”를 눌러야 공개돼요)" : "(원하지 않으면 소개 페이지에서 뺄 수 있어요)"}.
            건강·재물·직업·연애·결혼·인간관계를 담은 생애주기 전체 풀이는 나만 볼 수 있어요.
            입력한 생년월일과 태어난 시간은 생애주기 풀이 첫머리에 나만 볼 수 있게 함께 보관하고, 다른 회원과 관리자에게는 보이지 않아요. 풀이를 지우면 함께 지워져요.
          </span>
          <span className="t" style={{ display: "block", marginTop: 6, fontWeight: 700, color: "var(--red, #c33)" }}>
            명리학 풀이는 다시 만들 수 없어요. 생년월일과 성별, 태어난 시간을 꼭 확인한 뒤 “풀이 만들기”를 눌러 주세요. 받은 풀이는 언제든 다시 볼 수 있어요. 다시 받아 보기를 원하시면 관리자에게 요청해 주세요.
          </span>
        </div>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="l">성별</legend>
        {memberGender ? (
          <div className="card row" style={{ background: "var(--soft)", flexWrap: "wrap" }}>
            <b style={{ font: `700 ${fs(17)} var(--display)` }}>{memberGender}</b>
            <span className="small grow">회원정보에 등록된 성별이에요. 바꾸려면 설정 › 내 정보에서 고쳐 주세요.</span>
          </div>
        ) : (
          <>
            <div className="row">
              {(["남", "여"] as const).map((x) => (
                <button key={x} type="button" className="opt rowopt" aria-pressed={gender === x} onClick={() => setGender(x)}><span className="name grow">{x}</span><span className="tick" /></button>
              ))}
            </div>
            <span className="small">고른 성별은 회원정보에도 저장돼요.</span>
          </>
        )}
        <span className="small" style={{ display: "block", marginTop: 4 }}>성별은 대운(10년 단위 운의 흐름)의 방향과 결혼·자녀 해석에 쓰여요.</span>
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="l">생년월일</legend>
        <div className="row" style={{ marginBottom: 8 }}>
          <button type="button" className="opt rowopt" aria-pressed={calendar === "solar"} onClick={() => setCalendar("solar")}><span className="name grow">양력</span><span className="tick" /></button>
          <button type="button" className="opt rowopt" aria-pressed={calendar === "lunar"} onClick={() => setCalendar("lunar")}><span className="name grow">음력</span><span className="tick" /></button>
        </div>
        {/* 생년월일은 달력을 넘기기보다 숫자 8자리로 바로 쓰는 게 쉽다: 숫자 자판, 예시·안내 늘 보이기, 달력은 아이콘으로(1970년부터) */}
        <DateField mode="date" ariaLabel="생년월일" value={date} onChange={setDate}
          placeholder="예: 19650315" numeric typeFirst startYear={1970}
          hint="숫자 8자리로 바로 써도 돼요. 달력을 넘기지 않아도 돼요. (예: 1965년 3월 15일 → 19650315)" />
        {calendar === "lunar" && (
          <label className="row" style={{ gap: 8, marginTop: 8 }}>
            <input type="checkbox" checked={leap} onChange={(e) => setLeap(e.target.checked)} style={{ width: 22, height: 22 }} />
            <span style={{ fontWeight: 700 }}>윤달이에요</span>
          </label>
        )}
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="l">태어난 시간</legend>
        <div className="row" style={{ marginBottom: 8 }}>
          <button type="button" className="opt rowopt" aria-pressed={timeKnown} onClick={() => setTimeKnown(true)}><span className="name grow">알아요</span><span className="tick" /></button>
          <button type="button" className="opt rowopt" aria-pressed={!timeKnown} onClick={() => setTimeKnown(false)}><span className="name grow">모름</span><span className="tick" /></button>
        </div>
        {timeKnown ? (
          <>
            <input className="field" type="time" aria-label="태어난 시간" value={time} onChange={(e) => setTime(e.target.value)} list="saju-hours" />
            <datalist id="saju-hours">{HOURS.map((h) => <option key={h} value={h} />)}</datalist>
          </>
        ) : (
          <span className="small">시간을 모르면 시주(태어난 시의 기둥) 없이 풀이해요.</span>
        )}
      </fieldset>
      {err && <div className="msg bad" role="alert">{err}</div>}
      {progress}
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn" type="submit" disabled={busy || !ready} style={{ width: "auto", minWidth: 180 }}>{busy ? "만드는 중…" : "풀이 만들기"}</button>
        <button className="btn white" type="button" disabled={busy} style={{ width: "auto", minWidth: 120 }} onClick={() => setForm(false)}>취소</button>
      </div>
    </form>
  );

  // 아직 고르지 않음: 사주 보기 / 사주 안 보기
  if (r.readingStatus === "" || r.readingStatus === "none") {
    return (
      <section className="card" aria-label="명리학 풀이" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="say" style={{ alignItems: "center" }}><Mascot size={48} /><b style={{ font: `700 ${fs(17)} var(--display)` }}>명리학으로 사주를 볼까요?</b></div>
        <span className="small">
          성별과 생년월일, 태어난 시간을 알려 주시면 명리학 관점에서 생애주기 풀이(건강, 재물, 직업, 성격, 성향, 연애, 결혼, 인간관계)를 나만 볼 수 있게 만들어 드려요.
          입력하지 않으셔도 괜찮아요. 건너뛰어도 불이익은 없어요.
        </span>
        {form ? formView : (
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button className="btn" type="button" disabled={!canWrite || busy || !canRedo} style={{ width: "auto", minWidth: 180 }} onClick={() => setForm(true)}>명리학으로 사주 보기</button>
            <button className="btn white" type="button" disabled={!canWrite || busy} style={{ width: "auto", minWidth: 140 }} onClick={() => call("POST", { skip: true })}>사주 안 보기</button>
          </div>
        )}
        {err && !form && <div className="msg bad" role="alert">{err}</div>}
      </section>
    );
  }

  // 만드는 중이거나 중간에 멈춤(part1·part2): 이어서 만들기
  if (r.readingStatus === "part1" || r.readingStatus === "part2") {
    const next = r.readingStatus === "part1" ? 2 : 3;
    return (
      <section className="card" aria-label="명리학 풀이" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <b style={{ font: `700 ${fs(17)} var(--display)` }}>명리 풀이를 만드는 중이에요 ({next - 1}/3 완료)</b>
        {progress || <span className="small">풀이가 길어서 세 번에 나누어 만들어요. 중간에 멈췄다면 “이어서 만들기”를 눌러 주세요.</span>}
        {err && <div className="msg bad" role="alert">{err}</div>}
        {!busy && <button className="btn" type="button" style={{ width: "auto", alignSelf: "flex-start", minWidth: 180 }} onClick={() => run(next as 2 | 3)}>이어서 만들기</button>}
      </section>
    );
  }

  // 사주 안 보기를 골랐음: 나중에라도 볼 수 있게
  if (r.readingStatus === "skipped") {
    return (
      <section className="card" aria-label="명리학 풀이" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {form ? formView : (
          <div className="row" style={{ flexWrap: "wrap" }}>
            <span className="small grow">명리학 사주는 보지 않기로 했어요.</span>
            {canWrite && canRedo && <button className="mini" type="button" onClick={() => setForm(true)}>사주 보기</button>}
          </div>
        )}
      </section>
    );
  }

  // 풀이가 있음: 성격·성향(공개) + 생애주기 풀이(나만)
  // published: 소개가 이미 배포됐는지. 배포 뒤에는 "싣기"를 누르는 순간 다른 회원에게 보인다.
  const state = r.traitsShown
    ? published ? { tone: "ok", text: "소개 페이지에 공개 중" } : { tone: "ok", text: "최종 공개하면 소개 페이지 맨 끝에 실려요" }
    : { tone: "warn", text: "아직 공개되지 않았어요" };
  return (
    <section aria-label="명리학 풀이" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8, borderColor: r.traitsShown ? "var(--green)" : "var(--orange-t)" }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <b className="grow" style={{ font: `700 ${fs(17)} var(--display)` }}>명리학으로 본 성격과 성향</b>
          <span className={`pill ${state.tone}`}>{state.text}</span>
        </div>
        <p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.75 }}>{r.traitsMd}</p>
        {!r.traitsShown && published && (
          <span className="small">소개가 이미 공개돼 있어서 바로 공개하지 않았어요. 읽어 보고 괜찮으면 “소개 페이지에 싣기”를 눌러 주세요. 누르면 바로 다른 회원에게 보여요.</span>
        )}
        <div className="row" style={{ flexWrap: "wrap" }}>
          {r.traitsShown ? (
            <button className="mini" type="button" disabled={busy} onClick={() => call("PATCH", { traitsShown: false })}>소개 페이지에서 빼기</button>
          ) : (
            <button className="btn" type="button" disabled={busy} style={{ width: "auto", minWidth: 180, minHeight: 46, fontSize: fs(15) }}
              onClick={() => { if (!published || window.confirm("성격·성향 글을 소개 페이지 맨 끝에 실을까요? 바로 다른 회원에게 보여요.")) call("PATCH", { traitsShown: true }); }}>
              소개 페이지에 싣기
            </button>
          )}
        </div>
      </div>
      <details className="card">
        <summary style={{ fontWeight: 700, cursor: "pointer" }}>나만 보는 생애주기 명리 풀이 <span className="pill gray">나만 보기</span></summary>
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 12 }}>
          {r.sajuInfo ? <SajuInfoView info={r.sajuInfo} /> : <OldReadingNote />}
          <Md text={r.readingMd} />
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <button className="btn white" type="button" style={{ width: "auto", minHeight: 46, fontSize: fs(15) }} onClick={() => printReading(r.sajuInfo, r.readingMd)}>PDF로 내려받기</button>
            <button className="mini" type="button" onClick={() => downloadReading(r.sajuInfo, r.readingMd)}>글자 파일(.txt)</button>
          </div>
        </div>
        <span className="small" style={{ display: "block", marginTop: 8 }}>이 풀이는 나만 볼 수 있고, 관리자도 내려받을 수 없어요. 프로필 북의 내 프로필에서도 볼 수 있어요.</span>
      </details>
      {form ? formView : (
        <div className="row" style={{ flexWrap: "wrap" }}>
          {canWrite && canRedo && <button className="mini" type="button" disabled={busy} onClick={() => setForm(true)}>정보 다시 넣고 새로 풀이</button>}
          <button className="mini danger" type="button" disabled={busy}
            onClick={() => { if (window.confirm(`명리 풀이를 지울까요? 소개 페이지의 성격·성향 글도 함께 사라져요.${canRedo ? "" : "\n명리학 풀이는 한 번만 받을 수 있어서, 지우면 다시 받을 수 없어요."}`)) call("DELETE"); }}>
            풀이 지우기
          </button>
        </div>
      )}
      {err && !form && <div className="msg bad" role="alert">{err}</div>}
    </section>
  );
}
