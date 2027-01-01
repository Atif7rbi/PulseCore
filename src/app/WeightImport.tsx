import { useState } from "react";
import { LocalRecords, StorageError } from "../db/database";
import { useApp } from "./model";
import { demo, day, wall } from "./data";
import { Sheet } from "./ui";
import { parseWeight, weightShortcut } from "./weight-import";

export function WeightImport() {
  const { refresh, w } = useApp();
  const [open, show] = useState(false);
  const [manual, paste] = useState(false);
  const [saved, setSaved] = useState<ReturnType<typeof parseWeight>>();
  const newer = saved && w && w.measuredAt > saved.measuredAt ? w : undefined;
  const [message, explain] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    show(false);
    setSaved(undefined);
    explain("");
    paste(false);
  }

  async function sync(manualText?: string) {
    if (busy || demo) return;
    setBusy(true);
    explain("");
    const db = new LocalRecords();
    let stored = false;
    try {
      let text = manualText;
      if (text === undefined) {
        try {
          text = await navigator.clipboard.readText();
        } catch {
          paste(true);
          explain("تعذّرت قراءة الحافظة. الصق النص يدويًا في الحقل أدناه.");
          return;
        }
      }
      let reading;
      try {
        reading = parseWeight(text);
      } catch (error) {
        explain(
          error instanceof Error ? error.message : "تحقق من النص المنسوخ.",
        );
        return;
      }
      await db.open();
      await db.importWeight(reading);
      stored = true;
      setSaved(reading);
      await refresh();
    } catch (error) {
      explain(
        stored
          ? "أعد فتح نبض لتحديث العرض."
          : error instanceof StorageError
            ? error.message
            : "تعذّر حفظ الوزن. حاول مرة أخرى.",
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
          show(true);
        }}
      >
        مزامنة من صحتي
      </a>
      {open && (
        <Sheet
          title="مزامنة من صحتي"
          close={() => {
            if (!busy) close();
          }}
        >
          <div className="weight-import">
            {saved ? (
              <>
                <p role="status">✓ تم حفظ وزن صحتي</p>
                <strong dir="ltr">{saved.weight.toFixed(1)} kg</strong>
                <small>وقت القياس بتوقيت الرياض</small>
                <bdi dir="ltr">
                  {day(saved.measuredAt)} · {wall(saved.measuredAt)}:
                  {saved.measuredAt.slice(17, 23).replace(/\.000$/, "")}
                </bdi>
                {newer && (
                  <p>
                    الوزن الحالي{" "}
                    <bdi>
                      {newer.weight} {newer.unit}
                    </bdi>{" "}
                    من قياس أحدث.
                  </p>
                )}
                <button
                  type="button"
                  className="primary"
                  onClick={close}
                  disabled={busy}
                >
                  تم
                </button>
              </>
            ) : (
              <>
                <p>
                  بعد تشغيل اختصار «وزن نبض»، احفظ القراءة من الحافظة. سيُستبدل
                  الوزن المسجّل في الوقت نفسه.
                </p>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || demo}
                  onClick={() => sync()}
                >
                  {busy ? "جارٍ الحفظ…" : "قراءة الحافظة وحفظ الوزن"}
                </button>
                {manual && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sync(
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
                    <button className="soft" disabled={busy || demo}>
                      حفظ الوزن
                    </button>
                  </form>
                )}
              </>
            )}
            {message && <p role="alert">{message}</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}
