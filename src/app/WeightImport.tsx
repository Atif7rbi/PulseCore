import { useState } from "react";
import { LocalRecords, StorageError } from "../db/database";
import { useApp } from "./model";
import { demo, day, wall } from "./data";
import { Sheet } from "./ui";
import { parseWeight, weightShortcut } from "./weight-import";

export function WeightImport() {
  const { refresh } = useApp();
  const [open, show] = useState(false);
  const [manual, paste] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof parseWeight>>();
  const [message, explain] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setPreview(undefined);
    explain("");
    paste(false);
  }
  function inspect(text: string) {
    try {
      setPreview(parseWeight(text));
      explain("");
    } catch (error) {
      explain(error instanceof Error ? error.message : "تحقق من النص المنسوخ.");
      paste(true);
    }
  }
  async function readClipboard() {
    setBusy(true);
    try {
      inspect(await navigator.clipboard.readText());
    } catch {
      paste(true);
      explain("تعذّرت قراءة الحافظة. الصق النص يدويًا في الحقل أدناه.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!preview || busy || demo) return;
    setBusy(true);
    let stored = false;
    const db = new LocalRecords();
    try {
      await db.open();
      await db.importWeight(preview);
      stored = true;
      await refresh();
      show(false);
      reset();
    } catch (error) {
      explain(
        stored
          ? "حُفظت القراءة محليًا. أعد فتح نبض لتحديث العرض."
          : error instanceof StorageError
            ? error.message
            : "تعذّر حفظ القراءة. راجع سجل الوزن.",
      );
    } finally {
      db.close();
      setBusy(false);
    }
  }
  return (
    <>
      <a
        className="soft weight-shortcut"
        href={weightShortcut}
        onClick={() => {
          reset();
          show(true);
        }}
      >
        مزامنة من صحتي
      </a>
      {open && (
        <Sheet
          title="مزامنة من صحتي"
          close={() => {
            if (!busy) {
              show(false);
              reset();
            }
          }}
        >
          <div className="weight-import">
            {preview ? (
              <>
                <h3>معاينة قراءة الوزن</h3>
                <strong dir="ltr">{preview.weight.toFixed(1)} kg</strong>
                <small>وقت القياس بتوقيت الرياض</small>
                <bdi dir="ltr">
                  {day(preview.measuredAt)} · {wall(preview.measuredAt)}:
                  {preview.measuredAt.slice(17, 23).replace(/\.000$/, "")}
                </bdi>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || demo}
                  onClick={save}
                >
                  {busy ? "جارٍ الحفظ…" : "حفظ القراءة"}
                </button>
                <button
                  type="button"
                  className="soft"
                  disabled={busy}
                  onClick={reset}
                >
                  قراءة أخرى
                </button>
              </>
            ) : (
              <>
                <p>
                  بعد تشغيل اختصار «وزن نبض» والعودة إلى PulseCore، اقرأ الحافظة
                  لمعاينة الوزن ووقت القياس.
                </p>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={readClipboard}
                >
                  {busy ? "جارٍ قراءة الحافظة…" : "قراءة الحافظة"}
                </button>
                {message && <p role="alert">{message}</p>}
                {manual ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      inspect(
                        String(
                          new FormData(event.currentTarget).get("text") ?? "",
                        ),
                      );
                    }}
                  >
                    <label>
                      الصق الأسطر الثلاثة من الاختصار
                      <textarea
                        name="text"
                        dir="ltr"
                        rows={3}
                        required
                        autoComplete="off"
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        disabled={busy}
                      />
                    </label>
                    <button className="soft" disabled={busy}>
                      معاينة القراءة
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="soft"
                    disabled={busy}
                    onClick={() => paste(true)}
                  >
                    لصق يدوي
                  </button>
                )}
              </>
            )}
            {preview && message && <p role="alert">{message}</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}
