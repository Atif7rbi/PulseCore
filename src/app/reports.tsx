import { useState } from "react";
import { FileText, Copy, Share2, FileDown, Check } from "lucide-react";
import { Tabs, Toggle, Glyph, Chart, Empty } from "./ui";
import { useApp } from "./model";
import { day, demo } from "./data";
import { download } from "./download";
import {
  buildReport,
  periodRange,
  compareRanges,
  sections,
  types,
  periods,
  comparisons,
  rangeTitle,
  markdown,
  warning,
  type Range,
} from "./report";

function Dates({
  label,
  value,
  set,
}: {
  label: string;
  value: Range;
  set: (r: Range) => void;
}) {
  return (
    <>
      <h3>{label}</h3>
      <div className="pair">
        {(["start", "end"] as const).map((key, i) => (
          <label key={key}>
            {i ? "إلى" : "من"}
            <input
              type="date"
              max={day()}
              value={value[key]}
              onChange={(e) => set({ ...value, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
    </>
  );
}
export function Reports() {
  const { data } = useApp();
  const today = day();
  const [type, set] = useState(types[0]!);
  const [period, filter] = useState(periods[1]!);
  const [show, preview] = useState(false);
  const [anon, hide] = useState(true);
  const [compare, toggle] = useState(false);
  const [mode, change] = useState(comparisons[0]!);
  const [list, select] = useState(sections);
  const [custom, setCustom] = useState({ start: today, end: today });
  const [other, setOther] = useState({ start: today, end: today });
  const [feedback, message] = useState("");
  const [busy, setBusy] = useState(false);
  const manual = compare && mode === comparisons[3];
  const auto = compare && [comparisons[1], comparisons[2]].includes(mode);
  const range = periodRange(manual ? periods[3]! : period, today, custom);
  const bounds = compare ? compareRanges(mode, today, range, other) : { range };
  const invalid = (r: Range) =>
    !r.start || !r.end || r.start > r.end || r.end > today;
  const bad =
    (!auto && (manual || period === periods[3]) && invalid(custom)) ||
    (manual && invalid(other)) ||
    (compare && mode === comparisons[0] && !range.start);
  const report =
    !bad && list.length
      ? buildReport(data, { type, selection: list, ...bounds, anonymous: anon })
      : undefined;
  async function exportFile(action: string) {
    if (!report || demo || busy) return;
    message("");
    setBusy(true);
    try {
      const generated = { ...report, generatedOn: day() };
      const name = "PulseCore-" + generated.generatedOn;
      if (action === "PDF") {
        const { pdf } = await import("./pdf");
        download(await pdf(generated), name + ".pdf");
      } else {
        const content = markdown(generated);
        if (action === "copy") {
          await navigator.clipboard.writeText(content);
          message("نُسخ الملخص إلى الحافظة");
        } else if (action === "share" && navigator.share) {
          try {
            await navigator.share({ title: report.type, text: content });
          } catch (e) {
            if (e instanceof DOMException && e.name === "AbortError") return;
            download(
              new Blob([content], { type: "text/markdown;charset=utf-8" }),
              name + ".md",
            );
            message("تعذّرت المشاركة. طُلب تنزيل ملف Markdown.");
          }
        } else {
          download(
            new Blob([content], { type: "text/markdown;charset=utf-8" }),
            name + ".md",
          );
          if (action === "share")
            message("المشاركة غير متاحة. طُلب تنزيل ملف Markdown.");
        }
      }
    } catch {
      message("تعذّر إكمال العملية. تحقق من صلاحيات المتصفح.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section>
        <h3>
          <Glyph icon={FileText} />
          نوع التقرير
        </h3>
        <select
          aria-label="نوع التقرير"
          value={type}
          onChange={(e) => {
            set(e.target.value);
            const i = types.indexOf(e.target.value);
            select(i ? [sections[i - 1]!] : sections);
            preview(false);
          }}
        >
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <h3>الفترة</h3>
        {!auto && !manual && (
          <Tabs items={periods} value={period} set={filter} />
        )}
        {!auto && (manual || period === periods[3]) && (
          <Dates label="الفترة المحددة" value={custom} set={setCustom} />
        )}
        <Toggle label="مقارنة بالفترة السابقة" on={compare} set={toggle} />
        {compare && (
          <>
            <select
              aria-label="نوع المقارنة"
              value={mode}
              onChange={(e) => {
                change(e.target.value);
                if (e.target.value === comparisons[3]) filter(periods[3]!);
              }}
            >
              {comparisons.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {manual && (
              <Dates label="فترة المقارنة" value={other} set={setOther} />
            )}
          </>
        )}
        {bad ? (
          <p role="alert">
            اختر فترتين صالحتين حتى اليوم للمقارنة، أو حدّد تاريخي البداية
            والنهاية.
          </p>
        ) : (
          <small>
            {rangeTitle(bounds.range)}
            {bounds.previous && (
              <>
                <br />
                المقارنة · {rangeTitle(bounds.previous)}
              </>
            )}
          </small>
        )}
      </section>
      <section>
        <h3>الأقسام</h3>
        <div className="choices">
          {sections.map((x) => (
            <button
              key={x}
              aria-pressed={list.includes(x)}
              onClick={() =>
                select(
                  list.includes(x) ? list.filter((a) => a !== x) : [...list, x],
                )
              }
            >
              {list.includes(x) && <Check size={16} />}
              {x}
            </button>
          ))}
        </div>
        <Toggle label="إخفاء الاسم وتاريخ الميلاد" on={anon} set={hide} />
        <small>تُستبعد الصور دائمًا. {warning}</small>
      </section>
      <button
        disabled={!report}
        className="primary"
        onClick={() => preview(!show)}
      >
        {show ? "إخفاء المعاينة" : "معاينة التقرير"}
      </button>
      {show && report && (
        <section className="report">
          <h3>{report.type}</h3>
          {report.identity && <p>{report.identity}</p>}
          {report.blocks.map((b) => (
            <div key={b.title} className="stack">
              <h3>{b.title}</h3>
              {b.summary.map((s) => (
                <p key={s}>{s}</p>
              ))}
              {b.charts.map((c) => (
                <div key={c.label}>
                  <small>{c.label}</small>
                  <Chart label={c.label} values={c.values} labels={c.labels} />
                </div>
              ))}
              {[b, b.prior].map(
                (part, i) =>
                  part && (
                    <div key={i}>
                      {report.previous && (
                        <strong>
                          {rangeTitle(i ? report.previous : report.range)}
                        </strong>
                      )}
                      {part.rows.length ? (
                        part.rows.map((row, n) => (
                          <div key={n} className="report-row">
                            <small dir="ltr">{row.date}</small>
                            <span>
                              {row.details.split(" · ").map((part, index) => (
                                <span key={index}>
                                  {index > 0 && " · "}
                                  {part.endsWith(" mmHg") ? (
                                    <bdi dir="ltr">{part}</bdi>
                                  ) : (
                                    part
                                  )}
                                </span>
                              ))}
                            </span>
                          </div>
                        ))
                      ) : (
                        <Empty>لا توجد سجلات في هذه الفترة</Empty>
                      )}
                      {part.notes.map((note, n) => (
                        <p key={n}>{note}</p>
                      ))}
                    </div>
                  ),
              )}
            </div>
          ))}
        </section>
      )}
      <section>
        <h3>التصدير والمشاركة</h3>
        <small>
          {demo
            ? "غير متاحين في نسخة المعاينة"
            : "التقارير غير مشفّرة. عند تعذّر المشاركة يُنزّل ملف Markdown."}
        </small>
        <div className="pair">
          {(
            [
              ["PDF", FileDown, "PDF"],
              ["Markdown", FileText, "Markdown"],
              ["copy", Copy, "نسخ الملخص"],
              ["share", Share2, "مشاركة"],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              disabled={!report || busy || demo}
              onClick={() => exportFile(id)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
        {feedback && <p aria-live="polite">{feedback}</p>}
      </section>
    </>
  );
}
