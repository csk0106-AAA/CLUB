"use client";

import { useEffect, useState } from "react";

// 금액 칸 계산식: 엑셀처럼 "=3*5", "3+5", "=6/2", "=(3+2)*1000" 을 적으면 계산한 값(원 단위 정수)으로 바꾼다.
//  쓸 수 있는 것: 숫자, + - * / ( ), 쉼표(1,000), ×·÷·x. 계산할 수 없으면 null.
//  negative 가 true 면 마이너스 금액도 그대로 둔다(아니면 0 으로).
export function calcAmount(text: string, negative = false): number | null {
  const s = text.trim().replace(/^=/, "").replace(/[,\s]/g, "").replace(/[×xX]/g, "*").replace(/÷/g, "/");
  if (!s || !/^[0-9+\-*/().]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === "(") { i++; const v = expr(); if (peek() !== ")") throw 0; i++; return v; }
    if (peek() === "-") { i++; return -num(); }
    if (peek() === "+") { i++; return num(); }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (!m) throw 0;
    i += m[0].length;
    return Number(m[0]);
  };
  const term = (): number => {
    let v = num();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = num();
      if (op === "/" && r === 0) throw 0;
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = s[i++]; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  };
  try {
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return negative ? Math.round(v) : Math.max(0, Math.round(v));
  } catch {
    return null;
  }
}

// 계산식인지(숫자만 적은 것은 아님): + - * / ( ) 가 들어 있으면 계산식
export function isFormula(t: string, negative = false): boolean {
  const s = t.trim().replace(/^=/, "").replace(/[,\s]/g, "").replace(/^-/, "");
  return /[+\-*/×÷xX()]/.test(s) && calcAmount(t, negative) != null;
}
const normF = (t: string) => "=" + t.trim().replace(/^=/, "").trim();
// 저장된 계산식이 지금 금액과 맞을 때만 보여 준다(금액을 다른 곳에서 바꿨으면 숨김)
const liveF = (formula: string | undefined, value: number, neg = false) => (formula && isFormula(formula, neg) && calcAmount(formula, neg) === value ? normF(formula) : "");

// 칸 아래 작은 글씨로 계산식(엑셀처럼: 칸에는 결과, 누르면 계산식을 고칠 수 있다)
function withFormula(input: React.ReactNode, shown: string) {
  return (
    <span style={{ display: "block", minWidth: 0 }}>
      {input}
      {shown && <span className="small num" title="계산식(칸을 누르면 고칠 수 있어요)" style={{ display: "block", marginTop: 2, fontSize: "calc(11px * var(--fs, 1))", color: "var(--sub)", overflowWrap: "anywhere", lineHeight: 1.3 }}>{shown}</span>}
    </span>
  );
}

// 글자로 저장하는 금액 칸(비워 둘 수 있다: "" = 아직 안 적음). 계산식은 CalcField 와 같다.
//  formula 를 넘기면 계산식을 함께 다룬다: onChange(금액, 계산식 또는 "")
export function CalcText({ value, formula, onChange, ...rest }: {
  value: string;
  formula?: string;
  onChange: (s: string, formula: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const live = value === "" ? "" : liveF(formula, Number(value));
  const [focus, setFocus] = useState(false);
  const [text, setText] = useState(value);
  useEffect(() => { if (!focus) setText(value); }, [value, focus]);
  const toS = (t: string): string | null => (t.trim() === "" ? "" : (() => { const n = calcAmount(t); return n == null ? null : String(n); })());
  const fOf = (t: string) => (isFormula(t) ? normF(t) : "");
  const input = (
    <input
      title="=3*5 처럼 계산식을 넣으면 계산한 금액이 들어가요(+ - * /)"
      {...rest}
      type="text"
      value={text}
      onFocus={(e) => { setFocus(true); if (live) setText(live); rest.onFocus?.(e); }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const v = toS(t);
        if (v != null && (v !== value || fOf(t) !== live)) onChange(v, fOf(t));
      }}
      onBlur={(e) => {
        const v = toS(text);
        setFocus(false);
        if (v == null) setText(value);
        else { setText(v); if (v !== value || fOf(text) !== live) onChange(v, fOf(text)); }
        rest.onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        rest.onKeyDown?.(e);
      }}
    />
  );
  return formula === undefined ? input : withFormula(input, focus ? "" : live);
}

// 금액 입력칸: 적는 동안은 글자 그대로 두고, 계산되는 값이면 바로 onChange.
//  칸을 벗어나거나 Enter 를 누르면 계산한 숫자로 바꿔 보여 주고 onCommit(저장 등). 계산이 안 되면 원래 값으로 돌린다.
//  formula 를 넘기면 계산식을 칸 아래에 보여 주고, 칸을 누르면 계산식으로 고친다. onChange·onCommit 둘째 값 = 계산식(없으면 "")
//  휴대폰 숫자 자판에는 + * 가 없어서 inputMode 는 정하지 않는다(일반 자판).
export function CalcField({ value, formula, negative = false, onChange, onCommit, ...rest }: {
  value: number;
  formula?: string;
  negative?: boolean; // 마이너스 금액(환불 등) 허용
  onChange?: (n: number, formula: string) => void;
  onCommit?: (n: number, formula: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const live = liveF(formula, value, negative);
  const [focus, setFocus] = useState(false);
  const [text, setText] = useState(String(value));
  useEffect(() => { if (!focus) setText(String(value)); }, [value, focus]);
  const fOf = (t: string) => (isFormula(t, negative) ? normF(t) : "");
  const finish = () => {
    const n = text.trim() === "" ? 0 : calcAmount(text, negative);
    setFocus(false);
    const v = n ?? value;
    const f = n == null ? live : fOf(text);
    setText(String(v));
    onChange?.(v, f);
    onCommit?.(v, f);
  };
  const input = (
    <input
      title="=3*5 처럼 계산식을 넣으면 계산한 금액이 들어가요(+ - * /)"
      {...rest}
      type="text"
      value={text}
      onFocus={(e) => { setFocus(true); if (live) setText(live); rest.onFocus?.(e); }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const n = t.trim() === "" ? 0 : calcAmount(t, negative);
        if (n != null) onChange?.(n, fOf(t));
      }}
      onBlur={(e) => { finish(); rest.onBlur?.(e); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur(); // 칸을 벗어날 때 한 번만 계산·저장
        rest.onKeyDown?.(e);
      }}
    />
  );
  return formula === undefined ? input : withFormula(input, focus ? "" : live);
}
