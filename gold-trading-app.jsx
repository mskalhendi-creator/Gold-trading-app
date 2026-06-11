
import { useState, useEffect, useRef, useCallback } from "react";

// ─── THEME TOKENS ────────────────────────────────────────────────────────────
const T = {
  bg:      "#0A0C10",
  bgCard:  "#111318",
  bgPanel: "#161A22",
  border:  "#1E2330",
  borderHi:"#2A3145",
  gold:    "#D4AF37",
  goldLt:  "#F0D060",
  goldDim: "#7A6520",
  green:   "#22C55E",
  greenDim:"#14532D",
  greenBg: "#0D2218",
  red:     "#EF4444",
  redDim:  "#7F1D1D",
  redBg:   "#1C0A0A",
  blue:    "#3B82F6",
  blueBg:  "#0D1F3C",
  text:    "#E8EAF0",
  textSub: "#8892A4",
  textDim: "#4A5568",
  amber:   "#F59E0B",
  amberBg: "#1C1000",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function fmt(v, d = 2) {
  if (v === null || v === undefined) return "—";
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtPct(v) {
  if (!v) return "—";
  return (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
}
function sma(arr, n) {
  return arr.map((_, i) => i < n - 1 ? null : arr.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n);
}
function ema(arr, n) {
  const k = 2 / (n + 1);
  const res = [];
  for (let i = 0; i < arr.length; i++) {
    if (i === 0) { res.push(arr[0]); continue; }
    res.push(arr[i] * k + res[i - 1] * (1 - k));
  }
  return res;
}
function calcRSI(cls, n = 14) {
  const res = Array(n).fill(null);
  for (let i = n; i < cls.length; i++) {
    let g = 0, l = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const d = cls[j] - cls[j - 1];
      if (d > 0) g += d; else l -= d;
    }
    const al = l / n;
    res.push(al === 0 ? 100 : parseFloat((100 - 100 / (1 + g / n / al)).toFixed(2)));
  }
  return res;
}
function calcMACD(cls) {
  const e12 = ema(cls, 12), e26 = ema(cls, 26);
  const macd = cls.map((_, i) => e12[i] - e26[i]);
  const sig = ema(macd, 9);
  const hist = macd.map((v, i) => v - sig[i]);
  return { macd, sig, hist };
}
function calcBB(cls, n = 20, k = 2) {
  const mid = sma(cls, n);
  return cls.map((_, i) => {
    if (!mid[i]) return { u: null, m: null, l: null };
    const slice = cls.slice(i - n + 1, i + 1);
    const std = Math.sqrt(slice.reduce((s, v) => s + (v - mid[i]) ** 2, 0) / n);
    return { u: mid[i] + k * std, m: mid[i], l: mid[i] - k * std };
  });
}
function calcATR(candles, n = 14) {
  const tr = candles.map((c, i) => {
    if (i === 0) return c.h - c.l;
    const pc = candles[i - 1].c;
    return Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
  });
  return sma(tr, n);
}

// ─── DATA GENERATION ─────────────────────────────────────────────────────────
const BASE_PRICE = 3300;
function genCandles(tf, n = 120) {
  const vol = { "1M": 0.0008, "3M": 0.0012, "5M": 0.0015, "15M": 0.002, "30M": 0.0028, "1H": 0.004, "4H": 0.007, "1D": 0.012, "1W": 0.022 };
  const v = vol[tf] || 0.004;
  let p = BASE_PRICE * (0.96 + Math.random() * 0.06);
  const candles = [];
  for (let i = 0; i < n; i++) {
    const bias = 0.48 + Math.sin(i / 15) * 0.04;
    const ch = (Math.random() - bias) * v * p;
    const o = p, c = p + ch;
    const hi = Math.max(o, c) * (1 + Math.random() * v * 0.6);
    const lo = Math.min(o, c) * (1 - Math.random() * v * 0.6);
    const vol2 = 200 + Math.random() * 1800;
    candles.push({ o, h: hi, l: lo, c, v: vol2, t: i });
    p = c;
  }
  return candles;
}

// ─── MINI CANDLESTICK CHART (Canvas) ─────────────────────────────────────────
function CandleChart({ candles, indicators, height = 300 }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !candles.length) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth, H = height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const n = candles.length;
    const pad = { l: 10, r: 60, t: 12, b: 24 };
    const cW = (W - pad.l - pad.r) / n;
    const bodyW = Math.max(1, cW * 0.6);

    const cls = candles.map(c => c.c);
    const allVals = [...candles.flatMap(c => [c.h, c.l])];
    if (indicators.bb) {
      const bb = calcBB(cls);
      bb.forEach(b => { if (b.u) allVals.push(b.u, b.l); });
    }
    const minV = Math.min(...allVals) * 0.9995;
    const maxV = Math.max(...allVals) * 1.0005;
    const range = maxV - minV;
    const yScale = (H - pad.t - pad.b) / range;
    const yPos = v => pad.t + (maxV - v) * yScale;
    const xPos = i => pad.l + (i + 0.5) * cW;

    // Grid
    ctx.strokeStyle = T.border; ctx.lineWidth = 0.5;
    for (let g = 0; g <= 4; g++) {
      const y = pad.t + g * (H - pad.t - pad.b) / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
      const price = maxV - g * range / 4;
      ctx.fillStyle = T.textDim; ctx.font = "10px monospace"; ctx.textAlign = "left";
      ctx.fillText(fmt(price, 1), W - pad.r + 4, y + 3);
    }

    // BB
    if (indicators.bb) {
      const bb = calcBB(cls);
      ["u", "m", "l"].forEach((k, ki) => {
        ctx.beginPath(); ctx.strokeStyle = ki === 1 ? T.goldDim + "80" : T.blue + "50";
        ctx.lineWidth = ki === 1 ? 0.8 : 0.6; ctx.setLineDash(ki === 1 ? [4, 3] : []);
        bb.forEach((b, i) => {
          if (!b[k]) return;
          const x = xPos(i), y = yPos(b[k]);
          if (i === 0 || !bb[i - 1][k]) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke(); ctx.setLineDash([]);
      });
    }

    // MA
    if (indicators.ma) {
      const ma20 = sma(cls, 20), ma50 = sma(cls, 50);
      [[ma20, T.amber + "CC", 1], [ma50, T.blue + "CC", 1]].forEach(([ma, col, w]) => {
        ctx.beginPath(); ctx.strokeStyle = col; ctx.lineWidth = w;
        ma.forEach((v, i) => {
          if (!v) return;
          const x = xPos(i), y = yPos(v);
          if (!ma[i - 1]) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
      });
    }

    // Candles
    candles.forEach((c, i) => {
      const x = xPos(i);
      const isUp = c.c >= c.o;
      const col = isUp ? T.green : T.red;
      ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yPos(c.h)); ctx.lineTo(x, yPos(c.l));
      ctx.stroke();
      const oy = yPos(Math.max(c.o, c.c));
      const cy = yPos(Math.min(c.o, c.c));
      const bH = Math.max(1, cy - oy);
      ctx.fillStyle = isUp ? T.green : T.red;
      ctx.globalAlpha = isUp ? 0.85 : 0.9;
      ctx.fillRect(x - bodyW / 2, oy, bodyW, bH);
      ctx.globalAlpha = 1;
    });
  }, [candles, indicators, height]);

  return <canvas ref={ref} style={{ width: "100%", height, display: "block" }} />;
}

// ─── RSI CHART ───────────────────────────────────────────────────────────────
function RSIChart({ candles, height = 80 }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !candles.length) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    canvas.width = W * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
    const cls = candles.map(c => c.c);
    const rsi = calcRSI(cls);
    const n = rsi.length;
    const pad = { l: 10, r: 60, t: 8, b: 8 };
    const xStep = (W - pad.l - pad.r) / n;
    const yPos = v => pad.t + (100 - v) * (height - pad.t - pad.b) / 100;

    [70, 50, 30].forEach(lv => {
      ctx.strokeStyle = lv === 50 ? T.textDim + "40" : (lv === 70 ? T.red + "40" : T.green + "40");
      ctx.lineWidth = 0.5; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(pad.l, yPos(lv)); ctx.lineTo(W - pad.r, yPos(lv)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = T.textDim; ctx.font = "9px monospace"; ctx.textAlign = "left";
      ctx.fillText(lv, W - pad.r + 4, yPos(lv) + 3);
    });

    ctx.beginPath(); ctx.lineWidth = 1.2;
    rsi.forEach((v, i) => {
      if (!v) return;
      const x = pad.l + (i + 0.5) * xStep, y = yPos(v);
      const col = v > 70 ? T.red : v < 30 ? T.green : T.amber;
      ctx.strokeStyle = col;
      if (!rsi[i - 1]) { ctx.beginPath(); ctx.moveTo(x, y); }
      else { ctx.lineTo(x, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y); }
    });
  }, [candles, height]);
  return <canvas ref={ref} style={{ width: "100%", height, display: "block" }} />;
}

// ─── MACD CHART ──────────────────────────────────────────────────────────────
function MACDChart({ candles, height = 80 }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !candles.length) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    canvas.width = W * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
    const cls = candles.map(c => c.c);
    const { macd, sig, hist } = calcMACD(cls);
    const n = macd.length;
    const pad = { l: 10, r: 60, t: 8, b: 8 };
    const xStep = (W - pad.l - pad.r) / n;
    const allH = hist.filter(Boolean);
    const hMax = Math.max(...allH.map(Math.abs)) || 1;
    const yMid = height / 2;
    const yScale = (height - pad.t - pad.b) / 2 / hMax;
    const yPos = v => yMid - v * yScale;

    ctx.strokeStyle = T.textDim + "30"; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, yMid); ctx.lineTo(W - pad.r, yMid); ctx.stroke();

    hist.forEach((h, i) => {
      if (!h) return;
      const x = pad.l + (i + 0.5) * xStep;
      const barH = Math.abs(h * yScale);
      ctx.fillStyle = h >= 0 ? T.green + "80" : T.red + "80";
      ctx.fillRect(x - xStep * 0.3, h >= 0 ? yMid - barH : yMid, xStep * 0.6, barH);
    });

    [macd, sig].forEach((line, li) => {
      ctx.beginPath(); ctx.strokeStyle = li === 0 ? T.blue : T.amber; ctx.lineWidth = 1;
      line.forEach((v, i) => {
        if (!v) return;
        const x = pad.l + (i + 0.5) * xStep, y = yPos(v);
        if (!line[i - 1]) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }, [candles, height]);
  return <canvas ref={ref} style={{ width: "100%", height, display: "block" }} />;
}

// ─── BADGE ───────────────────────────────────────────────────────────────────
function Badge({ type, children }) {
  const styles = {
    buy:     { bg: T.greenBg,  border: T.green,   color: T.green },
    sell:    { bg: T.redBg,    border: T.red,      color: T.red },
    neutral: { bg: "#1A1E28",  border: T.border,   color: T.textSub },
    gold:    { bg: T.amberBg,  border: T.gold,     color: T.gold },
    warn:    { bg: T.amberBg,  border: T.amber,    color: T.amber },
    blue:    { bg: T.blueBg,   border: T.blue,     color: T.blue },
  };
  const s = styles[type] || styles.neutral;
  return (
    <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600, background: s.bg, border: `0.5px solid ${s.border}`, color: s.color, letterSpacing: "0.02em" }}>
      {children}
    </span>
  );
}

// ─── PANEL WRAPPER ────────────────────────────────────────────────────────────
function Panel({ title, icon, children, noPad }) {
  return (
    <div style={{ background: T.bgCard, border: `0.5px solid ${T.border}`, borderRadius: 10, overflow: "hidden", marginBottom: 10 }}>
      {title && (
        <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 14px", borderBottom: `0.5px solid ${T.border}`, background: T.bgPanel }}>
          {icon && <span style={{ fontSize: 14, color: T.gold }}>{icon}</span>}
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text, letterSpacing: "0.04em", textTransform: "uppercase" }}>{title}</span>
        </div>
      )}
      <div style={noPad ? {} : { padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

// ─── METRIC CARD ─────────────────────────────────────────────────────────────
function MetricCard({ label, value, sub, color }) {
  return (
    <div style={{ background: T.bgPanel, border: `0.5px solid ${T.border}`, borderRadius: 8, padding: "8px 12px" }}>
      <div style={{ fontSize: 10, color: T.textDim, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600, color: color || T.text, letterSpacing: "-0.01em" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: T.textSub, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ─── RISK CALCULATOR ─────────────────────────────────────────────────────────
function RiskCalc({ currentPrice }) {
  const [cap, setCap] = useState(10000);
  const [risk, setRisk] = useState(2);
  const [entry, setEntry] = useState(currentPrice || 3300);
  const [sl, setSl] = useState(currentPrice ? currentPrice - 50 : 3250);
  const [tp, setTp] = useState(currentPrice ? currentPrice + 100 : 3400);
  const [lev, setLev] = useState(1);

  const riskAmt = cap * risk / 100;
  const slDist = Math.abs(entry - sl);
  const tpDist = Math.abs(tp - entry);
  const size = slDist > 0 ? (riskAmt / slDist * lev) : 0;
  const profit = size * tpDist;
  const rr = slDist > 0 ? (tpDist / slDist).toFixed(2) : "—";
  const isLong = tp > entry;

  const inp = (val, set, label, step = 1) => (
    <div>
      <div style={{ fontSize: 10, color: T.textDim, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
      <input type="number" value={val} step={step}
        onChange={e => set(parseFloat(e.target.value) || 0)}
        style={{ width: "100%", background: T.bg, border: `0.5px solid ${T.borderHi}`, borderRadius: 6, padding: "6px 10px", color: T.text, fontSize: 13, outline: "none" }}
      />
    </div>
  );

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
        {inp(cap, setCap, "رأس المال ($)", 100)}
        {inp(risk, setRisk, "المخاطرة (%)", 0.5)}
        {inp(entry, setEntry, "سعر الدخول", 0.01)}
        {inp(sl, setSl, "وقف الخسارة (SL)", 0.01)}
        {inp(tp, setTp, "هدف الربح (TP)", 0.01)}
        {inp(lev, setLev, "الرافعة المالية", 1)}
      </div>
      <div style={{ background: T.bg, borderRadius: 8, padding: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {[
          ["مبلغ المخاطرة", `$${fmt(riskAmt)}`, T.amber],
          ["حجم الصفقة", `${fmt(size, 3)} oz`, T.text],
          ["نسبة R:R", `1 : ${rr}`, parseFloat(rr) >= 2 ? T.green : parseFloat(rr) >= 1 ? T.amber : T.red],
          ["الربح المتوقع", `$${fmt(profit)}`, T.green],
          ["نوع الصفقة", isLong ? "شراء LONG" : "بيع SHORT", isLong ? T.green : T.red],
          ["مسافة SL", `$${fmt(slDist)}`, T.textSub],
        ].map(([l, v, c]) => (
          <div key={l}>
            <div style={{ fontSize: 10, color: T.textDim, marginBottom: 2 }}>{l}</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: c }}>{v}</div>
          </div>
        ))}
      </div>
      {parseFloat(rr) < 1.5 && slDist > 0 && (
        <div style={{ marginTop: 8, padding: "7px 10px", background: T.amberBg, border: `0.5px solid ${T.amber}40`, borderRadius: 6, fontSize: 11, color: T.amber }}>
          ⚠️ نسبة R:R أقل من 1:1.5 — يُنصح بإعادة ضبط الأهداف
        </div>
      )}
    </div>
  );
}

// ─── ALERTS PANEL ─────────────────────────────────────────────────────────────
function AlertsPanel({ currentPrice }) {
  const [alerts, setAlerts] = useState([
    { price: 3350, dir: "above", sym: "XAU/USD", triggered: false },
    { price: 3250, dir: "below", sym: "XAU/USD", triggered: false },
  ]);
  const [newPrice, setNewPrice] = useState("");
  const [dir, setDir] = useState("above");

  useEffect(() => {
    setAlerts(prev => prev.map(a => ({
      ...a,
      triggered: a.dir === "above" ? currentPrice >= a.price : currentPrice <= a.price,
    })));
  }, [currentPrice]);

  const add = () => {
    if (!newPrice) return;
    setAlerts(prev => [...prev, { price: parseFloat(newPrice), dir, sym: "XAU/USD", triggered: false }]);
    setNewPrice("");
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <input type="number" value={newPrice} placeholder="السعر..."
          onChange={e => setNewPrice(e.target.value)}
          style={{ flex: 1, background: T.bg, border: `0.5px solid ${T.borderHi}`, borderRadius: 6, padding: "7px 10px", color: T.text, fontSize: 12, outline: "none" }}
        />
        <select value={dir} onChange={e => setDir(e.target.value)}
          style={{ background: T.bgPanel, border: `0.5px solid ${T.border}`, borderRadius: 6, padding: "7px 8px", color: T.text, fontSize: 12, cursor: "pointer" }}>
          <option value="above">فوق</option>
          <option value="below">تحت</option>
        </select>
        <button onClick={add}
          style={{ padding: "7px 14px", background: T.gold, border: "none", borderRadius: 6, color: T.bg, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          + إضافة
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {alerts.map((a, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 10px", background: a.triggered ? T.greenBg : T.bgPanel, border: `0.5px solid ${a.triggered ? T.green + "60" : T.border}`, borderRadius: 7 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, color: a.triggered ? T.green : T.textSub }}>{a.triggered ? "🔔" : "🔕"}</span>
              <span style={{ fontSize: 12, color: T.text }}>{a.sym} {a.dir === "above" ? "فوق" : "تحت"} <strong style={{ color: T.gold }}>${fmt(a.price)}</strong></span>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {a.triggered && <Badge type="buy">تم التفعيل</Badge>}
              <button onClick={() => setAlerts(prev => prev.filter((_, j) => j !== i))}
                style={{ background: "none", border: "none", color: T.textDim, cursor: "pointer", fontSize: 14, lineHeight: 1 }}>×</button>
            </div>
          </div>
        ))}
        {!alerts.length && <div style={{ fontSize: 12, color: T.textDim, textAlign: "center", padding: 12 }}>لا توجد تنبيهات. أضف تنبيهاً أعلاه.</div>}
      </div>
    </div>
  );
}

// ─── NEWS PANEL ──────────────────────────────────────────────────────────────
const NEWS_DATA = [
  { time: "منذ 13 دق", title: "CPI مايو 4.2% — مطابق للتوقعات، الذهب يهبط نحو $4,100", tag: "sell", source: "BLS" },
  { time: "منذ 2 سا", title: "الفيد: 70% احتمال رفع فائدة قبل نهاية 2026", tag: "sell", source: "CME FedWatch" },
  { time: "منذ 3 سا", title: "البنوك المركزية اشترت 244 طن ذهب في Q1 2026", tag: "buy", source: "WGC" },
  { time: "منذ 5 سا", title: "توترات الشرق الأوسط: ضربات أمريكية قرب مضيق هرمز", tag: "buy", source: "Reuters" },
  { time: "منذ 8 سا", title: "UBS يبقي هدف الذهب عند $6,500 نهاية 2026", tag: "buy", source: "UBS Research" },
  { time: "أمس", title: "NFP مايو أعلى من التوقعات — ضغط على توقعات خفض الفائدة", tag: "sell", source: "BLS" },
  { time: "أمس", title: "الدولار يرتفع أمام كلاسيكي الملاذ الآمن بعد بيانات التوظيف", tag: "sell", source: "Bloomberg" },
];

function NewsPanel() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {NEWS_DATA.map((n, i) => (
        <div key={i} style={{ padding: "9px 0", borderBottom: i < NEWS_DATA.length - 1 ? `0.5px solid ${T.border}` : "none", display: "flex", gap: 10, alignItems: "flex-start" }}>
          <div style={{ minWidth: 65, fontSize: 10, color: T.textDim, paddingTop: 2 }}>{n.time}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: T.text, lineHeight: 1.5, marginBottom: 4 }}>{n.title}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Badge type={n.tag === "buy" ? "buy" : "sell"}>{n.tag === "buy" ? "داعم" : "ضاغط"}</Badge>
              <span style={{ fontSize: 10, color: T.textDim }}>{n.source}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── CALENDAR PANEL ──────────────────────────────────────────────────────────
const EVENTS = [
  { day: "اليوم", time: "8:30", name: "CPI مايو 2026", imp: "h", result: "4.2% ✓ صدر" },
  { day: "غداً", time: "8:30", name: "PPI مايو 2026", imp: "h", result: null },
  { day: "غداً", time: "14:00", name: "ثقة المستهلك — ميشيغان", imp: "m", result: null },
  { day: "16 يونيو", time: "20:00", name: "قرار FOMC — Warsh (أول اجتماع)", imp: "h", result: null },
  { day: "17 يونيو", time: "20:30", name: "مؤتمر صحفي للفيد", imp: "h", result: null },
];

function CalendarPanel() {
  const impColor = { h: T.red, m: T.amber, l: T.green };
  const impLabel = { h: "عالي", m: "متوسط", l: "منخفض" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {EVENTS.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: i < EVENTS.length - 1 ? `0.5px solid ${T.border}` : "none" }}>
          <div style={{ minWidth: 55, fontSize: 10, color: T.textDim, textAlign: "right" }}>
            <div>{e.day}</div>
            <div style={{ color: T.textSub, marginTop: 1 }}>{e.time} ET</div>
          </div>
          <div style={{ width: 3, height: 3, borderRadius: "50%", background: impColor[e.imp], flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: T.text }}>{e.name}</div>
            {e.result && <div style={{ fontSize: 10, color: T.green, marginTop: 2 }}>{e.result}</div>}
          </div>
          <Badge type={e.imp === "h" ? "sell" : e.imp === "m" ? "warn" : "neutral"}>
            {impLabel[e.imp]}
          </Badge>
        </div>
      ))}
    </div>
  );
}

// ─── ZONES PANEL ─────────────────────────────────────────────────────────────
function ZonesPanel({ price }) {
  const p = price || 3300;
  const zones = [
    { label: "مقاومة 3", price: p * 1.065, type: "res", note: "مقاومة شهرية" },
    { label: "مقاومة 2", price: p * 1.042, type: "res", note: "قمة الأسبوع الماضي" },
    { label: "مقاومة 1", price: p * 1.018, type: "res", note: "MA 50 اليومي" },
    { label: "السعر الحالي", price: p, type: "cur", note: "XAU/USD" },
    { label: "دعم 1", price: p * 0.984, type: "sup", note: "قاع الأمس" },
    { label: "دعم 2", price: p * 0.967, type: "sup", note: "منطقة تاريخية" },
    { label: "دعم 3 — قاع 2026", price: p * 0.944, type: "sup", note: "أدنى مستوى 2026" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      {zones.map((z, i) => {
        const col = z.type === "res" ? T.red : z.type === "sup" ? T.green : T.gold;
        const bg = z.type === "res" ? T.redBg : z.type === "sup" ? T.greenBg : T.amberBg;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px", background: bg, border: `0.5px solid ${col}30`, borderRadius: 7 }}>
            <div style={{ width: 4, height: 28, background: col, borderRadius: 2, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: T.textSub }}>{z.label}</div>
              <div style={{ fontSize: 10, color: T.textDim, marginTop: 1 }}>{z.note}</div>
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: col }}>${fmt(z.price)}</div>
          </div>
        );
      })}
    </div>
  );
}

// ─── STRATEGY PANEL ──────────────────────────────────────────────────────────
function StrategyPanel({ signals }) {
  const overall = signals?.overall || "neutral";
  const steps = [
    { n: "1", title: "تحديد الاتجاه العام (HTF)", desc: "راجع الإطار اليومي 1D والأسبوعي 1W. هل السعر فوق MA50؟ هل هيكل السوق صاعد (HH/HL)؟", check: overall === "buy" },
    { n: "2", title: "انتظر الارتداد لمنطقة قيمة", desc: "مناطق الدعم، FVG، Order Block على إطار 4H أو 1H. لا تدخل في قمة الموجة.", check: false },
    { n: "3", title: "تأكيد الدخول على LTF", desc: "شمعة انعكاس على 15M أو 5M مع RSI < 35 (للشراء) أو > 65 (للبيع) + MACD cross.", check: false },
    { n: "4", title: "ضع الصفقة مع إدارة المخاطر", desc: "SL تحت آخر قاع (شراء) أو فوق آخر قمة (بيع). R:R لا يقل عن 1:2. لا تخاطر أكثر من 2%.", check: false },
    { n: "5", title: "إدارة الصفقة المفتوحة", desc: "أغلق 50% عند TP1، حرك SL لنقطة التعادل (BE)، دع الباقي يجري حتى TP2.", check: false },
  ];
  return (
    <div>
      <div style={{ padding: "8px 12px", background: overall === "buy" ? T.greenBg : overall === "sell" ? T.redBg : T.bgPanel, border: `0.5px solid ${overall === "buy" ? T.green + "50" : overall === "sell" ? T.red + "50" : T.border}`, borderRadius: 8, marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: T.text }}>التوصية الحالية:</span>
        <Badge type={overall === "buy" ? "buy" : overall === "sell" ? "sell" : "neutral"}>
          {overall === "buy" ? "شراء ✓" : overall === "sell" ? "بيع ✓" : "انتظار"}
        </Badge>
      </div>
      {steps.map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 10, paddingBottom: 10, marginBottom: i < steps.length - 1 ? 0 : 0 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}>
            <div style={{ width: 24, height: 24, borderRadius: "50%", background: s.check ? T.green : T.bgPanel, border: `1.5px solid ${s.check ? T.green : T.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: s.check ? T.bg : T.textDim, flexShrink: 0 }}>
              {s.check ? "✓" : s.n}
            </div>
            {i < steps.length - 1 && <div style={{ width: 1, flex: 1, background: T.border, minHeight: 20 }} />}
          </div>
          <div style={{ paddingBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: s.check ? T.green : T.text, marginBottom: 3 }}>{s.title}</div>
            <div style={{ fontSize: 11, color: T.textSub, lineHeight: 1.6 }}>{s.desc}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── AI ANALYSIS ─────────────────────────────────────────────────────────────
function AIAnalysis({ candles, tf, signals }) {
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);

  const analyze = async () => {
    setLoading(true); setResult("");
    const cls = candles.map(c => c.c);
    const last = cls[cls.length - 1];
    const rsiVals = calcRSI(cls);
    const rsiLast = rsiVals.filter(Boolean).pop();
    const ma20 = sma(cls, 20).filter(Boolean).pop();
    const ma50 = sma(cls, 50).filter(Boolean).pop();

    const prompt = `أنت محلل تداول خبير في الذهب XAU/USD.
البيانات الحالية:
- الفريم: ${tf}
- السعر: $${last.toFixed(2)}
- RSI: ${rsiLast?.toFixed(1)}
- MA20: $${ma20?.toFixed(2)}, MA50: $${ma50?.toFixed(2)}
- السعر ${last > ma20 ? "فوق" : "تحت"} MA20 و${last > ma50 ? "فوق" : "تحت"} MA50
- CPI مايو 2026: 4.2% (مطابق)، الفيد متشدد، 70% احتمال رفع فائدة
قدّم تحليلاً موجزاً في 5-6 أسطر: الاتجاه، المستويات المهمة، التوصية مع SL وTP، وتحذير المخاطرة. باللغة العربية.`;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      const data = await res.json();
      const text = data.content?.map(b => b.text || "").join("") || "تعذر التحليل.";
      setResult(text);
    } catch {
      setResult("تعذر الاتصال بمحرك التحليل.");
    }
    setLoading(false);
  };

  return (
    <div>
      <button onClick={analyze} disabled={loading}
        style={{ width: "100%", padding: "9px 0", background: loading ? T.bgPanel : T.gold, border: "none", borderRadius: 8, color: loading ? T.textSub : T.bg, fontSize: 13, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", marginBottom: 10, letterSpacing: "0.03em" }}>
        {loading ? "⏳ جاري التحليل بالذكاء الاصطناعي..." : "✦ تحليل بالذكاء الاصطناعي"}
      </button>
      {result && (
        <div style={{ background: T.bg, border: `0.5px solid ${T.gold}40`, borderRadius: 8, padding: 12, fontSize: 12, color: T.text, lineHeight: 1.8, whiteSpace: "pre-wrap" }}>
          {result}
        </div>
      )}
      {!result && !loading && (
        <div style={{ fontSize: 11, color: T.textDim, textAlign: "center" }}>اضغط للحصول على تحليل فوري بالذكاء الاصطناعي</div>
      )}
    </div>
  );
}

// ─── MAIN APP ────────────────────────────────────────────────────────────────
const TFS = ["1M", "3M", "5M", "15M", "30M", "1H", "4H", "1D", "1W"];
const PANELS = [
  { id: "strategy", label: "استراتيجية", icon: "⚡" },
  { id: "ai",       label: "AI تحليل",   icon: "✦" },
  { id: "zones",    label: "مناطق",       icon: "⬚" },
  { id: "news",     label: "أخبار",       icon: "📰" },
  { id: "calendar", label: "الأسبوع",     icon: "📅" },
  { id: "alerts",   label: "تنبيهات",     icon: "🔔" },
  { id: "calc",     label: "الحاسبة",     icon: "⊞" },
];

export default function App() {
  const [tf, setTf] = useState("1H");
  const [candles, setCandles] = useState(() => genCandles("1H"));
  const [indicators, setIndicators] = useState({ ma: true, bb: true, rsi: true, macd: false });
  const [activePanel, setActivePanel] = useState("strategy");
  const [showSubChart, setShowSubChart] = useState("rsi");

  useEffect(() => { setCandles(genCandles(tf)); }, [tf]);

  // Live price tick
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      setCandles(prev => {
        const last = { ...prev[prev.length - 1] };
        const delta = (Math.random() - 0.49) * 0.0006 * last.c;
        last.c = last.c + delta;
        last.h = Math.max(last.h, last.c);
        last.l = Math.min(last.l, last.c);
        return [...prev.slice(0, -1), last];
      });
      setTick(t => t + 1);
    }, 2000);
    return () => clearInterval(id);
  }, []);

  const cls = candles.map(c => c.c);
  const last = cls[cls.length - 1];
  const prev = cls[cls.length - 2];
  const chgPct = ((last - prev) / prev * 100);
  const isUp = last >= prev;
  const rsiVals = calcRSI(cls);
  const rsiLast = rsiVals.filter(Boolean).pop() || 50;
  const ma20 = sma(cls, 20).filter(Boolean).pop();
  const ma50 = sma(cls, 50).filter(Boolean).pop();
  const bb = calcBB(cls);
  const bbLast = bb.filter(b => b.u).pop() || { u: null, l: null };
  const atr = calcATR(candles).filter(Boolean).pop() || 0;

  const maSignal = last > ma20 && last > ma50 ? "buy" : last < ma20 && last < ma50 ? "sell" : "neutral";
  const rsiSignal = rsiLast > 68 ? "sell" : rsiLast < 32 ? "buy" : "neutral";
  const bbSignal = bbLast.u && last > bbLast.u ? "sell" : bbLast.l && last < bbLast.l ? "buy" : "neutral";
  const signals_arr = [maSignal, rsiSignal, bbSignal];
  const buyCount = signals_arr.filter(s => s === "buy").length;
  const sellCount = signals_arr.filter(s => s === "sell").length;
  const overall = buyCount >= 2 ? "buy" : sellCount >= 2 ? "sell" : "neutral";
  const signals = { overall, maSignal, rsiSignal, bbSignal };

  const indBtn = (key, label) => (
    <button key={key} onClick={() => setIndicators(p => ({ ...p, [key]: !p[key] }))}
      style={{ padding: "3px 10px", fontSize: 11, borderRadius: 5, border: `0.5px solid ${indicators[key] ? T.gold : T.border}`, background: indicators[key] ? T.amberBg : "transparent", color: indicators[key] ? T.gold : T.textDim, cursor: "pointer", fontWeight: indicators[key] ? 600 : 400 }}>
      {label}
    </button>
  );

  const panelBtn = (p) => {
    const active = activePanel === p.id;
    return (
      <button key={p.id} onClick={() => setActivePanel(active ? null : p.id)}
        style={{ padding: "5px 10px", fontSize: 11, borderRadius: 6, border: `0.5px solid ${active ? T.gold : T.border}`, background: active ? T.amberBg : T.bgPanel, color: active ? T.gold : T.textSub, cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontWeight: active ? 600 : 400, whiteSpace: "nowrap" }}>
        <span>{p.icon}</span><span>{p.label}</span>
      </button>
    );
  };

  return (
    <div style={{ background: T.bg, minHeight: "100vh", color: T.text, fontFamily: "'Inter', system-ui, sans-serif", direction: "rtl" }}>
      {/* TOP BAR */}
      <div style={{ background: T.bgCard, borderBottom: `0.5px solid ${T.border}`, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", background: T.amberBg, border: `1.5px solid ${T.gold}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>✦</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.gold, letterSpacing: "0.06em" }}>GOLD APEX</div>
              <div style={{ fontSize: 10, color: T.textDim, marginTop: -1 }}>XAU/USD · محترف</div>
            </div>
          </div>
          <div style={{ width: 1, height: 28, background: T.border }} />
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 700, color: T.text, letterSpacing: "-0.02em" }}>${fmt(last)}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: isUp ? T.green : T.red }}>
                {isUp ? "▲" : "▼"} {fmtPct(chgPct)}
              </span>
            </div>
            <div style={{ fontSize: 10, color: T.textDim }}>
              <span style={{ color: isUp ? T.green + "80" : T.red + "80" }}>● LIVE</span>
              {" "} ATR: {fmt(atr)}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Badge type={overall === "buy" ? "buy" : overall === "sell" ? "sell" : "neutral"}>
            {overall === "buy" ? "إشارة شراء" : overall === "sell" ? "إشارة بيع" : "انتظار"}
          </Badge>
          <div style={{ fontSize: 11, color: T.textDim, display: "flex", gap: 4 }}>
            <span style={{ color: T.green }}>↑{buyCount}</span>/<span style={{ color: T.red }}>↓{sellCount}</span>
          </div>
        </div>
      </div>

      <div style={{ padding: "10px 12px", maxWidth: 1200, margin: "0 auto" }}>
        {/* METRICS ROW */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))", gap: 6, marginBottom: 10 }}>
          <MetricCard label="افتتاح" value={`$${fmt(candles[candles.length - 1].o)}`} />
          <MetricCard label="أعلى" value={`$${fmt(candles[candles.length - 1].h)}`} color={T.green} />
          <MetricCard label="أدنى" value={`$${fmt(candles[candles.length - 1].l)}`} color={T.red} />
          <MetricCard label="RSI" value={rsiLast.toFixed(1)} color={rsiLast > 70 ? T.red : rsiLast < 30 ? T.green : T.amber} sub={rsiLast > 70 ? "تشبع شراء" : rsiLast < 30 ? "تشبع بيع" : "محايد"} />
          <MetricCard label="MA 20" value={`$${fmt(ma20)}`} color={last > ma20 ? T.green : T.red} />
          <MetricCard label="MA 50" value={`$${fmt(ma50)}`} color={last > ma50 ? T.green : T.red} />
        </div>

        {/* TIMEFRAME ROW */}
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
          {TFS.map(t => (
            <button key={t} onClick={() => setTf(t)}
              style={{ padding: "4px 10px", fontSize: 11, borderRadius: 5, border: `0.5px solid ${tf === t ? T.gold : T.border}`, background: tf === t ? T.amberBg : "transparent", color: tf === t ? T.gold : T.textDim, cursor: "pointer", fontWeight: tf === t ? 700 : 400, letterSpacing: "0.03em" }}>
              {t}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          {[["ma", "MA"], ["bb", "BB"], ["rsi", "RSI"], ["macd", "MACD"]].map(([k, l]) => indBtn(k, l))}
        </div>

        {/* CHART */}
        <div style={{ background: T.bgCard, border: `0.5px solid ${T.border}`, borderRadius: 10, overflow: "hidden", marginBottom: 8 }}>
          <CandleChart candles={candles} indicators={indicators} height={280} />
          <div style={{ borderTop: `0.5px solid ${T.border}` }}>
            <div style={{ display: "flex", gap: 0, borderBottom: `0.5px solid ${T.border}` }}>
              {[["rsi", "RSI"], ["macd", "MACD"]].map(([k, l]) => (
                <button key={k} onClick={() => setShowSubChart(k)}
                  style={{ padding: "5px 14px", fontSize: 11, border: "none", borderLeft: `0.5px solid ${T.border}`, background: showSubChart === k ? T.bgPanel : "transparent", color: showSubChart === k ? T.gold : T.textDim, cursor: "pointer" }}>
                  {l}
                </button>
              ))}
            </div>
            {showSubChart === "rsi" ? <RSIChart candles={candles} height={80} /> : <MACDChart candles={candles} height={80} />}
          </div>
        </div>

        {/* SIGNAL CARDS */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 6, marginBottom: 10 }}>
          {[
            ["التوصية الكلية", overall === "buy" ? "buy" : overall === "sell" ? "sell" : "neutral", overall === "buy" ? "شراء ✓" : overall === "sell" ? "بيع ✓" : "انتظار"],
            ["المتوسطات MA", maSignal === "buy" ? "buy" : maSignal === "sell" ? "sell" : "neutral", maSignal === "buy" ? "شراء" : maSignal === "sell" ? "بيع" : "محايد"],
            [`RSI (${rsiLast.toFixed(0)})`, rsiSignal === "buy" ? "buy" : rsiSignal === "sell" ? "sell" : "neutral", rsiSignal === "buy" ? "تشبع بيع" : rsiSignal === "sell" ? "تشبع شراء" : "محايد"],
            ["Bollinger", bbSignal === "buy" ? "buy" : bbSignal === "sell" ? "sell" : "neutral", bbSignal === "buy" ? "دعم BB" : bbSignal === "sell" ? "مقاومة BB" : "داخل النطاق"],
          ].map(([label, type, val]) => (
            <div key={label} style={{ background: T.bgCard, border: `0.5px solid ${T.border}`, borderRadius: 8, padding: "8px 10px" }}>
              <div style={{ fontSize: 10, color: T.textDim, marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</div>
              <Badge type={type}>{val}</Badge>
            </div>
          ))}
        </div>

        {/* ACTION BUTTONS */}
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 10 }}>
          {PANELS.map(panelBtn)}
        </div>

        {/* ACTIVE PANEL */}
        {activePanel === "strategy" && (
          <Panel title="خطوات الاستراتيجية — GOLD APEX" icon="⚡">
            <StrategyPanel signals={signals} />
          </Panel>
        )}
        {activePanel === "ai" && (
          <Panel title="التحليل بالذكاء الاصطناعي" icon="✦">
            <AIAnalysis candles={candles} tf={tf} signals={signals} />
          </Panel>
        )}
        {activePanel === "zones" && (
          <Panel title="مناطق الدعم والمقاومة" icon="⬚">
            <ZonesPanel price={last} />
          </Panel>
        )}
        {activePanel === "news" && (
          <Panel title="آخر أخبار الذهب" icon="📰">
            <NewsPanel />
          </Panel>
        )}
        {activePanel === "calendar" && (
          <Panel title="التقويم الاقتصادي" icon="📅">
            <CalendarPanel />
          </Panel>
        )}
        {activePanel === "alerts" && (
          <Panel title="التنبيهات السعرية" icon="🔔">
            <AlertsPanel currentPrice={last} />
          </Panel>
        )}
        {activePanel === "calc" && (
          <Panel title="حاسبة إدارة المخاطر" icon="⊞">
            <RiskCalc currentPrice={last} />
          </Panel>
        )}

        {/* FOOTER */}
        <div style={{ textAlign: "center", padding: "16px 0", fontSize: 10, color: T.textDim, borderTop: `0.5px solid ${T.border}`, marginTop: 4 }}>
          GOLD APEX v1.0 · للأغراض التعليمية · التداول ينطوي على مخاطر
        </div>
      </div>
    </div>
  );
}
