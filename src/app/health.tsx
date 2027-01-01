import { Fragment, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  HeartPulse,
  Plus,
  Scale,
  Activity,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Target,
  FlaskConical,
} from "lucide-react";
import { useApp } from "./model";
import { WeightImport } from "./WeightImport";
import { daily, compareLabs, weekStart } from "./history";
import { demo, day, date, kilos, number, armLabel } from "./data";
import { Chart, Glyph, Tabs, Row, Empty, Add } from "./ui";
import {
  validPressure,
  validPulse,
  validWeight,
  type BloodPressure,
  type Weight,
} from "../db/models";
import {
  pressureLabel,
  pressureNotes,
  pressureSeries,
  weightPeriod,
  excluded,
} from "./measurements";
function PressureBadge({ reading }: { reading: BloodPressure }) {
  const label = pressureLabel(reading);
  return (
    <span className="pressure-badge" data-level={label}>
      {label}
    </span>
  );
}
export function Pressure() {
  const { bp, b, stamp, edit, go } = useApp();
  const readings = bp.filter(validPressure).slice(0, 14).reverse();
  const [openId, setOpenId] = useState<string>();
  const other =
    b?.comparisonId &&
    bp.find(
      (x) =>
        x.comparisonId === b.comparisonId && x.id !== b.id && x.arm !== b.arm,
    );
  const expanded = !!other && openId === b?.comparisonId;
  const pair = b && other ? [b, other] : [];
  const high = other && pressureLabel(other) === "مرتفع جدًا";
  return (
    <section className="hero">
      <div className="between">
        <button onClick={() => go("الصحة", "الضغط")}>
          <Glyph icon={HeartPulse} />
          ضغط الدم
          <ChevronLeft size={15} />
        </button>
        <button className="pill" onClick={() => edit("الضغط")}>
          <Plus size={16} />
          قياس جديد
        </button>
      </div>
      <div className="heroBody">
        <div>
          <div className="reading" dir="ltr">
            {b ? (
              <>
                {b.systolic}
                <i>/</i>
                {b.diastolic}
              </>
            ) : (
              "— / —"
            )}
          </div>
          <div className="pressure-unit">
            <small dir="ltr">mmHg</small>
            {b && <PressureBadge reading={b} />}
          </div>
          {other && (
            <button
              className="link compare-toggle"
              aria-expanded={expanded}
              onClick={() => setOpenId(expanded ? undefined : b?.comparisonId)}
            >
              {expanded ? "إخفاء المقارنة" : "مقارنة"}
              {expanded ? (
                <ChevronUp aria-hidden />
              ) : (
                <ChevronDown aria-hidden />
              )}
            </button>
          )}
        </div>
        {b && (
          <div className="trend">
            <Chart
              mini
              values={readings.map((r) => r.systolic)}
              label="الانقباضي"
            />
            <small>آخر القياسات الانقباضية</small>
          </div>
        )}
      </div>
      {high && (
        <small className="measurement-alert" role="alert">
          {armLabel(other.arm)} ·{" "}
          <bdi dir="ltr">
            {other.systolic}/{other.diastolic}
          </bdi>{" "}
          · مرتفع جدًا
        </small>
      )}
      {b && pressureNotes(b) && (
        <small className="measurement-alert">{pressureNotes(b)}</small>
      )}
      {expanded && (
        <div className="pressure-comparison">
          <div className="pair">
            {(["right", "left"] as const).map((arm) => {
              const row = pair.find((x) => x.arm === arm)!;
              return (
                <div key={arm}>
                  <strong>{arm === "right" ? "اليمنى" : "اليسرى"}</strong>
                  <bdi dir="ltr">
                    {row.systolic}/{row.diastolic}
                  </bdi>
                  <small>{stamp(row.measuredAt)}</small>
                  <PressureBadge reading={row} />
                  {pressureNotes(row) && <small>{pressureNotes(row)}</small>}
                </div>
              );
            })}
          </div>
          <Row
            title="متوسط القراءتين"
            end={
              <bdi dir="ltr">
                {pair.every(validPressure) ? avgBP(pair) : "—"} mmHg
              </bdi>
            }
          />
          {!pair.every(validPressure) && (
            <small>
              راجع الإدخال · لا يمكن حساب المتوسط مع قراءة غير صالحة
            </small>
          )}
        </div>
      )}
      {b?.arm && !b.comparisonId && validPressure(b) && (
        <button
          className="link"
          onClick={() =>
            edit("الضغط", { compareWith: b, details: "إضافة قراءة للمقارنة" })
          }
        >
          إضافة قراءة للمقارنة · {b.arm === "right" ? "اليسرى" : "اليمنى"}
        </button>
      )}
      <small className="meta">
        {b
          ? stamp(b.measuredAt) + "   ·   " + armLabel(b.arm)
          : "ابدأ بتسجيل أول قياس للضغط والنبض"}
      </small>
    </section>
  );
}
function Delta({ n }: { n?: number }) {
  return n !== undefined ? (
    <b className="delta" dir="ltr">
      {n < 0 ? <ArrowDownLeft /> : n > 0 ? <ArrowUpRight /> : null}
      {number(Math.abs(n))}
    </b>
  ) : null;
}
export function Pair() {
  const {
    bp,
    weights,
    validWeights,
    w,
    previousWeight,
    current,
    unit,
    convert,
    stamp,
    go,
  } = useApp();
  const weekly = weightPeriod(weights);
  const pulses = bp.filter(validPulse);
  return (
    <div className="pair">
      {[true, false].map((pulse) => {
        const item = pulse ? pulses[0] : w;
        const values = pulse
          ? pulses.slice(0, 12).map((x) => x.pulse)
          : validWeights.slice(0, 10).map((x) => convert(kilos(x)));
        const title = pulse ? "النبض" : "الوزن";
        return (
          <button
            key={title}
            className={"box metric " + (pulse ? "rose" : "purple")}
            onClick={() => go("الصحة", pulse ? "الضغط" : "الوزن")}
          >
            <div className="between">
              <strong>
                <Glyph icon={pulse ? Activity : Scale} />
                {title}
              </strong>
              <Delta
                n={
                  pulse
                    ? values[1] !== undefined
                      ? values[0]! - values[1]
                      : undefined
                    : current && previousWeight
                      ? convert(current - kilos(previousWeight))
                      : undefined
                }
              />
            </div>
            <div className="value" dir="ltr">
              {pulse
                ? (pulses[0]?.pulse ?? "—")
                : current
                  ? convert(current)
                  : "—"}{" "}
              <small>{pulse ? "bpm" : unit}</small>
            </div>
            <small>{item ? stamp(item.measuredAt) : "لا توجد قياسات"}</small>
            {!pulse && (
              <span className="weight-average">
                <small>متوسط الوزن · آخر 7 أيام</small>
                {weekly.meanKg === undefined ? (
                  <small>لا توجد قراءات خلال آخر 7 أيام</small>
                ) : (
                  <span>
                    <bdi dir="ltr">
                      {convert(weekly.meanKg).toFixed(1)} {unit}
                    </bdi>
                    <small>عدد القراءات {weekly.count}</small>
                  </span>
                )}
              </span>
            )}
            <Chart mini label={title} values={values.reverse()} />
          </button>
        );
      })}
    </div>
  );
}
export function Goals({ full = false }: { full?: boolean }) {
  const {
    current,
    target,
    unit,
    convert,
    progress,
    change,
    percent,
    remaining,
    validWeights: weights,
    previousWeight,
    base,
    bmi,
    p,
    go,
  } = useApp();
  return (
    <section>
      <h3>
        <Glyph icon={Target} tone="purple" />
        تقدّم الوزن
      </h3>
      <div className="between">
        <div>
          <small>الوزن الحالي</small>
          <bdi className="value">
            {current ? convert(current) : "—"} <small>{unit}</small>
          </bdi>
        </div>
        <div>
          <small>المستهدف</small>
          <bdi className="value">
            {target ? convert(target) : "—"} <small>{unit}</small>
          </bdi>
        </div>
      </div>
      <div className="goal-summary">
        <div
          className="goal-ring"
          style={{
            background:
              "conic-gradient(var(--accent) " +
              (progress ?? 0) +
              "%, var(--soft) 0)",
          }}
        >
          <div>
            <bdi>{progress === undefined ? "—" : progress + "%"}</bdi>
            <small>نحو الهدف</small>
          </div>
        </div>
        <div className="goal-values">
          <Row
            title="وزن البداية"
            end={
              base ? (
                <bdi>
                  {convert(kilos(base))} {unit}
                </bdi>
              ) : (
                "—"
              )
            }
          />
          <Row
            title="التغيّر منذ البداية"
            end={
              change === undefined ? (
                "—"
              ) : (
                <bdi dir="ltr">
                  {convert(change)} {unit} · {percent}%
                </bdi>
              )
            }
          />
          <Row
            title="المتبقي للهدف"
            end={
              remaining === undefined ? (
                "—"
              ) : (
                <bdi>
                  {convert(remaining)} {unit}
                </bdi>
              )
            }
          />
        </div>
      </div>
      {target === undefined && (
        <button className="link" onClick={() => go("الملف الشخصي")}>
          تحديد الوزن المستهدف
        </button>
      )}
      {full ? (
        <>
          <Row title="مؤشر كتلة الجسم" end={bmi ?? "—"} />
          <Row title="بداية المتابعة" end={p?.trackingStart ?? "—"} />
          <Row
            title="مقارنة بالقراءة السابقة"
            end={
              current && previousWeight ? (
                <bdi>
                  {convert(current - kilos(previousWeight))} {unit}
                </bdi>
              ) : (
                "—"
              )
            }
          />
        </>
      ) : (
        <Chart
          mini
          values={weights
            .slice(0, 12)
            .reverse()
            .map((x) => convert(kilos(x)))}
          label="الوزن"
        />
      )}
    </section>
  );
}
const average = (xs: number[]) =>
  xs.length ? number(xs.reduce((a, b) => a + b, 0) / xs.length) : "—";
const avgBP = (xs: BloodPressure[]) =>
  xs.length
    ? average(xs.map((r) => r.systolic)) +
      " / " +
      average(xs.map((r) => r.diastolic))
    : "—";
export function Health() {
  const { bp, weights, edit, go, tab, stamp, convert, unit } = useApp();
  const [period, set] = useState("أسبوع"),
    [measure, choose] = useState("الانقباضي");
  const kind = tab || "الضغط",
    pressure = kind === "الضغط",
    days = period === "أسبوع" ? 7 : 30;
  const age = (t: string) =>
    (Date.parse(day()) - Date.parse(day(t))) / 86400000;
  const inPeriod = (x: { measuredAt: string }) =>
    age(x.measuredAt) >= 0 && age(x.measuredAt) < days;
  const recent = bp.filter(inPeriod);
  const rows = weights.filter(inPeriod).reverse();
  const {
    pressures,
    pulses,
    oxygen,
    validOxygen,
    pressureNote,
    pulseNote,
    oxygenNote,
  } = pressureSeries(recent);
  const series = {
    الانقباضي: pressures,
    الانبساطي: pressures,
    النبض: pulses,
    الأكسجين: validOxygen,
  };
  const chartRows = pressure
    ? [...series[measure as keyof typeof series]].reverse()
    : rows.filter(validWeight);
  const chartValue = (row: BloodPressure | Weight) => {
    if ("weight" in row) return convert(kilos(row));
    if (measure === "النبض") return row.pulse;
    if (measure === "الأكسجين") return row.oxygenPercent!;
    return measure === "الانقباضي" ? row.systolic : row.diastolic;
  };
  const mean = (offset: number) => {
    const { meanKg, excluded: invalid } = weightPeriod(weights, days, offset);
    return {
      info: excluded("الوزن", invalid),
      end: (
        <bdi>
          {meanKg === undefined ? "—" : convert(meanKg).toFixed(1)} {unit}
        </bdi>
      ),
    };
  };
  return (
    <>
      <Tabs
        items={["الضغط", "الوزن", "التحاليل"]}
        value={kind}
        set={(v) => go("الصحة", v)}
      />
      {kind === "التحاليل" ? (
        <Extra kind={kind} />
      ) : (
        <>
          <h2>{pressure ? "ضغط الدم والنبض" : "الوزن وقياسات الجسم"}</h2>
          {pressure ? (
            <>
              <Pressure />
              <Row
                title="آخر نبض"
                icon={Activity}
                tone="rose"
                end={<bdi>{bp.find(validPulse)?.pulse ?? "—"} bpm</bdi>}
              />
            </>
          ) : (
            <>
              <div className="pair">
                <Add title="تسجيل الوزن" go={() => edit(kind)} />
                <WeightImport />
              </div>
              <Goals full />
            </>
          )}
          <section>
            <div className="between">
              <h3>اتجاه القياسات</h3>
              <Tabs items={["أسبوع", "شهر"]} value={period} set={set} />
            </div>
            {pressure && (
              <Tabs
                items={["الانقباضي", "الانبساطي", "النبض", "الأكسجين"]}
                value={measure}
                set={choose}
              />
            )}
            <Chart
              key={measure + period}
              label={
                pressure
                  ? measure === "الأكسجين"
                    ? "الأكسجين · %"
                    : measure
                  : unit
              }
              values={chartRows.map(chartValue)}
              labels={chartRows.map((r) => date(r.measuredAt))}
            />
            {pressure ? (
              <>
                <details className="pressure-guide">
                  <summary>كيف تُصنّف القراءة؟</summary>
                  <small>
                    شارة «مرتفع جدًا» للقراءة الفردية عند 180 انقباضيًا أو 120
                    انبساطيًا فأكثر. إذا صاحبها ألم في الصدر أو ضيق تنفّس، اطلب
                    الطوارئ فورًا. وفق NHS لقياس الضغط المنزلي لدى البالغين. تُصنّف
                    القراءة مرتفعة عند 135 انقباضيًا أو 85 انبساطيًا فأكثر. إذا لم
                    يتحقق الارتفاع، تُصنّف منخفضة دون 90 أو 60، وطبيعية فيما
                    بينهما. الشارة تصف القراءة وحدها ولا تشخّص حالة.
                  </small>
                  <small>
                    حدود الإدخال للتحقق من الأخطاء فقط. الانقباضي 50–300
                    والانبساطي 30–200 mmHg، والنبض 20–300 في الدقيقة والأكسجين
                    70–100٪، وهو نطاق تقييم دقة أجهزة قياس التأكسج. دون 95٪ يظهر
                    تنبيه انخفاض. راجع القراءة إذا خرجت عن النطاق.
                  </small>
                  <a
                    href="https://www.nhs.uk/conditions/high-blood-pressure/"
                    rel="noreferrer"
                    target="_blank"
                  >
                    NHS · الضغط المرتفع
                  </a>
                  <a
                    href="https://www.nhs.uk/conditions/low-blood-pressure-hypotension/"
                    rel="noreferrer"
                    target="_blank"
                  >
                    NHS · الضغط المنخفض
                  </a>
                </details>
                <Row
                  title="متوسط الضغط"
                  info={pressureNote}
                  end={<bdi dir="ltr">{avgBP(pressures)} mmHg</bdi>}
                />
                <Row
                  title="متوسط النبض"
                  info={pulseNote}
                  end={<bdi>{average(pulses.map((x) => x.pulse))} bpm</bdi>}
                />
                {oxygen.length > 0 && (
                  <Row
                    title="متوسط الأكسجين"
                    info={oxygenNote}
                    end={
                      <bdi>
                        {validOxygen.length
                          ? average(validOxygen.map((x) => x.oxygenPercent!)) +
                            "%"
                          : "—"}
                      </bdi>
                    }
                  />
                )}
                {(["left", "right"] as const).map((a) => (
                  <Row
                    key={a}
                    title={"الذراع " + (a === "left" ? "اليسرى" : "اليمنى")}
                    end={
                      <bdi dir="ltr">
                        {avgBP(pressures.filter((x) => x.arm === a))}
                      </bdi>
                    }
                  />
                ))}
              </>
            ) : (
              <>
                <small>
                  نطاق الإدخال للبالغين 10–700 كجم أو ما يعادله بالرطل. حدود
                  واسعة لرصد أخطاء الوحدة والأصفار الزائدة، وليست نطاقًا صحيًا.
                </small>
                <Row title="متوسط الفترة" {...mean(0)} />
                <Row title="الفترة السابقة" {...mean(days)} />
              </>
            )}
          </section>
          <section>
            <h3>سجل القياسات</h3>
            {(pressure ? bp : weights).map((r) => (
              <Row
                key={r.id}
                title={
                  "weight" in r ? (
                    <>
                      <bdi>
                        {r.weight} {r.unit}
                      </bdi>
                      {!validWeight(r) && (
                        <span className="pressure-badge">راجع الإدخال</span>
                      )}
                    </>
                  ) : (
                    <>
                      <bdi dir="ltr">
                        {r.systolic} / {r.diastolic} mmHg
                      </bdi>
                      <PressureBadge reading={r} />
                    </>
                  )
                }
                info={
                  stamp(r.measuredAt) +
                  ("systolic" in r
                    ? " · " +
                      armLabel(r.arm) +
                      " · " +
                      r.pulse +
                      " bpm" +
                      (r.oxygenPercent
                        ? " · SpO₂ " + r.oxygenPercent + "%"
                        : "") +
                      (pressureNotes(r) ? " · " + pressureNotes(r) : "")
                    : r.waist
                      ? " · الخصر " + r.waist.value + " " + r.waist.unit
                      : "")
                }
                action={() => edit(kind, { record: r })}
              />
            ))}
            {!(pressure ? bp : weights).length && (
              <Empty>ستظهر القياسات هنا لتعديلها ومقارنتها</Empty>
            )}
          </section>
        </>
      )}
    </>
  );
}
export function Extra({ kind }: { kind: string }) {
  const { data, stamp, edit } = useApp();
  const rows = data.extra.filter((x) => x.kind === kind);
  const [period, set] = useState("الكل");
  const lab = kind === "التحاليل";
  const injection = kind === "حقنة";
  const list = rows.filter(
    (x) =>
      period === "الكل" ||
      Date.parse(day()) - Date.parse(day(x.time)) < 30 * 86400000,
  );
  const results = list.flatMap((x) =>
    x.entry?.kind === "التحاليل" ? [x.entry.row] : [],
  );
  const comparisons = compareLabs(results);
  const totals = daily(data.extra);
  const summary: Record<string, string> = {
    الماء: totals.water + " مل",
    وجبة: String(totals.meals),
    النوم: totals.sleepSeconds ? totals.sleep : "—",
    النشاط: totals.minutes + " دقيقة",
  };
  return (
    <>
      <Add
        title={injection ? "تسجيل حقنة تيرزيباتيد" : "تسجيل " + kind}
        go={() => edit(kind)}
      />
      <section>
        <h3>
          {lab
            ? "التحاليل الطبية"
            : injection
              ? "سجل الحقن الأسبوعية"
              : "السجل"}
        </h3>
        {lab && (
          <Tabs items={["الكل", "آخر 30 يومًا"]} set={set} value={period} />
        )}
        {summary[kind] && (
          <Row title="إجمالي اليوم" end={<bdi>{summary[kind]}</bdi>} />
        )}
        {!list.length && <Empty>لم تُسجّل أي بيانات لهذه الفترة</Empty>}
        {list.map((x, i) => (
          <Fragment key={x.entry?.row.id ?? i}>
            {injection &&
              (!list[i - 1] ||
                weekStart(list[i - 1]!.time) !== weekStart(x.time)) && (
                <small>
                  أسبوع <bdi>{weekStart(x.time)}</bdi>
                </small>
              )}
            <Row
              icon={lab ? FlaskConical : undefined}
              title={x.title}
              info={
                <>
                  {x.entry?.kind === "التحاليل" ? (
                    <bdi>{x.entry.row.testDate}</bdi>
                  ) : (
                    stamp(x.time)
                  )}
                  {x.detail && (
                    <>
                      <br />
                      {x.detail}
                    </>
                  )}
                </>
              }
              end={
                <bdi className={lab || kind === "النوم" ? "" : "localized"}>
                  {x.value}
                </bdi>
              }
              action={
                x.entry ? () => edit(kind, { entry: x.entry }) : undefined
              }
            />
          </Fragment>
        ))}
        {comparisons.map(({ recent, previous }) => (
          <Row
            key={recent.id}
            title={"مقارنة · " + recent.test}
            info={
              <>
                <bdi>{previous.testDate}</bdi> ·{" "}
                <bdi>
                  {previous.result} {previous.unit ?? ""}
                </bdi>
                <br />
                <bdi>{recent.testDate}</bdi> ·{" "}
                <bdi>
                  {recent.result} {recent.unit ?? ""}
                </bdi>
              </>
            }
          />
        ))}
        {lab && demo && list[0] && list[1] && (
          <Row
            title="مقارنة بالنتيجة السابقة"
            info={date(list[1].time) + " ← " + date(list[0].time)}
            end={
              <bdi>
                {list[1].value} → {list[0].value}
              </bdi>
            }
          />
        )}
      </section>
    </>
  );
}
