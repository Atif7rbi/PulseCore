import "fake-indexeddb/auto";
import { beforeEach, afterEach, test, expect, vi } from "vitest";
import { LocalRecords, schemaV1 } from "../src/db/database";
import { exportBackup, inspectBackup } from "../src/db/backup";
import {
  buildReport,
  periodRange,
  compareRanges,
  markdown,
  sections,
} from "../src/app/report";
import { history } from "../src/app/history";
import type { Data } from "../src/app/data";
let db: LocalRecords;
beforeEach(() => {
  db = new LocalRecords();
});
afterEach(async () => {
  db.close();
  await indexedDB.deleteDatabase("PulseCoreDB");
  vi.restoreAllMocks();
});
const date = "2026-03-01";
const event = "2026-02-28T21:00:00.000Z";
const earlier = "2026-02-28T20:59:00.000Z";
const prescription = {
  dosage: "A",
  schedule: { frequency: "daily" as const, times: ["00:00"] },
};
async function seed() {
  await db.create("profile", {
    name: "هوية خاصة",
    birthDate: "1990-03-01",
    photo: new Blob(["sample-photo"], { type: "image/png" }),
    height: { value: 180, unit: "cm" },
  });
  const med = await db.create("medications", {
    name: "دواء تجريبي",
    prescription,
    state: "active",
  });
  await db.logDose({
    medicationId: med.id,
    scheduledAt: event,
    status: "taken",
    takenAt: event,
  });
  await db.changePrescription(
    med.id,
    { ...prescription, dosage: "B" },
    "2026-03-01T00:00:00.000Z",
  );
  await db.archive(med.id);
  await db.create("fasting_sessions", { startAt: earlier });
  await db.create("meal_logs", {
    name: "قهوة",
    type: "مشروب",
    contents: "حليب",
    eatenAt: event,
  });
  await db.create("lab_results", {
    category: "أخرى",
    test: "فحص",
    result: "سلبي",
    testDate: date,
  });
  await db.create("water_logs", { ml: 250, drankAt: event });
}
test("full round trip preserves identifiers, timestamps, photo and history", async () => {
  await seed();
  const raw = await exportBackup(db);
  const original = JSON.parse(raw);
  expect(original.appVersion).toBe("1.0.5");
  expect(Object.keys(original.stores)).toHaveLength(14);
  const checked = await inspectBackup(raw);
  await db.create("water_logs", { ml: 500, drankAt: event });
  await checked.restore(db);
  expect(JSON.parse(await exportBackup(db)).stores).toEqual(original.stores);
  expect(await (await db.current("profile"))?.photo?.text()).toBe(
    "sample-photo",
  );
  expect((await db.list("medication_logs"))[0]?.dosageSnapshot).toBe("A");
});
test("legacy V1 and V2 restore without a new manifest", async () => {
  await seed();
  const { database, exportedAt, stores } = JSON.parse(await exportBackup(db));
  for (const version of [1, 2]) {
    const subset =
      version === 1
        ? Object.fromEntries(
            Object.keys(schemaV1).map((name) => [name, stores[name]]),
          )
        : stores;
    const preview = await inspectBackup(
      JSON.stringify({ database, exportedAt, version, stores: subset }),
    );
    await preview.restore(db);
    expect(await db.list("water_logs")).toHaveLength(version === 1 ? 0 : 1);
    expect((await db.list("medication_changes"))[0]?.updated.dosage).toBe("B");
  }
});
test("invalid or incomplete files cannot replace records", async () => {
  await seed();
  const original = JSON.parse(await exportBackup(db));
  const legacy = {
    database: original.database,
    exportedAt: original.exportedAt,
    version: 2,
    stores: original.stores,
  };
  const invalid = [
    "{",
    JSON.stringify({ ...legacy, version: 3 }),
    JSON.stringify({ ...legacy, stores: {} }),
    JSON.stringify({
      ...original,
      stores: { ...original.stores, water_logs: [] },
    }),
    ...(
      [
        (s: typeof original.stores) => s.water_logs.push(s.water_logs[0]),
        (s) => (s.medication_logs[0].medicationId = crypto.randomUUID()),
        (s) => (s.profile[0].photo.base64 = "invalid"),
        (s) => (s.water_logs[0].ml = -1),
        (s) => (s.medication_changes[0].updated.dosage = "C"),
        (s) => s.profile.push({ ...s.profile[0], id: crypto.randomUUID() }),
      ] as ((s: typeof original.stores) => unknown)[]
    ).map((change) => {
      const copy = structuredClone(legacy);
      change(copy.stores);
      return JSON.stringify(copy);
    }),
  ];
  for (const text of invalid)
    await expect(inspectBackup(text)).rejects.toThrow();
  expect(JSON.parse(await exportBackup(db)).stores).toEqual(original.stores);
});
test("failure during replacement rolls back prior writes", async () => {
  await seed();
  const prepared = await inspectBackup(await exportBackup(db));
  await db.create("water_logs", { ml: 550, drankAt: event });
  const before = await db.snapshot();
  const dbAccess = db as unknown as {
    db: { table: (name: string) => { bulkAdd: () => Promise<void> } };
  };
  const table = dbAccess.db.table("water_logs");
  vi.spyOn(table, "bulkAdd").mockRejectedValueOnce(new Error("write failed"));
  await expect(prepared.restore(db)).rejects.toThrow();
  expect((await db.snapshot()).stores).toEqual(before.stores);
});
test("encrypted round trip, fresh salt and IV, wrong password and tampering", async () => {
  await seed();
  const password = "synthetic-password";
  const raw = await exportBackup(db, password);
  const a = JSON.parse(raw),
    b = JSON.parse(await exportBackup(db, password));
  expect(a.salt).not.toBe(b.salt);
  expect(a.iv).not.toBe(b.iv);
  expect(raw).not.toContain("هوية خاصة");
  expect(raw).not.toContain(password);
  await expect(inspectBackup(raw, "wrong")).rejects.toThrow();
  await expect(
    inspectBackup(
      JSON.stringify({
        ...a,
        payload: (a.payload[0] === "A" ? "B" : "A") + a.payload.slice(1),
      }),
      password,
    ),
  ).rejects.toThrow();
  await expect(
    inspectBackup(JSON.stringify({ ...a, version: 2 }), password),
  ).rejects.toThrow();
  expect(await db.list("water_logs")).toHaveLength(1);
  const checked = await inspectBackup(raw, password);
  await checked.restore(db);
  expect((await db.current("profile"))?.name).toBe("هوية خاصة");
}, 15000);
test("Riyadh dates, units, changes, BMI, selected sections and identity exclusion", async () => {
  await seed();
  const bp = {
    arm: "left",
    pressureUnit: "mmHg",
    systolic: 120,
    diastolic: 80,
    pulse: 72,
    measuredAt: event,
  } as const;
  await db.create("blood_pressure_records", bp);
  await db.create("blood_pressure_records", {
    ...bp,
    measuredAt: earlier,
    systolic: 110,
  });
  const removed = await db.create("blood_pressure_records", {
    ...bp,
    systolic: 299,
  });
  await db.remove("blood_pressure_records", removed.id);
  await db.create("weight_records", {
    weight: 180,
    unit: "lb",
    measuredAt: event,
  });
  await db.create("weight_records", {
    weight: 80,
    unit: "kg",
    measuredAt: "2026-03-01T10:00:00.000Z",
  });
  const data: Data = {
    profile: await db.current("profile"),
    bp: await db.list("blood_pressure_records"),
    weights: await db.list("weight_records"),
    meds: await db.list("medications"),
    logs: await db.list("medication_logs"),
    changes: await db.list("medication_changes"),
    fasts: await db.list("fasting_sessions"),
    extra: await history(db),
  };
  const range = { start: date, end: date };
  const options = {
    type: "تقرير",
    range,
    selection: sections,
    anonymous: true,
    previous: { start: "2026-02-28", end: "2026-02-28" },
  };
  const report = buildReport(data, options);
  const text = markdown(report);
  expect(text).not.toMatch(/هوية خاصة|1990-03-01|sample-photo|299|undefined/);
  expect(text).toContain("الفرق +10 mmHg");
  expect(text).toContain("180 lb");
  expect(text).toContain("BMI 24.7");
  expect(text).toContain("سلبي");
  expect(text).toContain("| 2026-03-01 | أخرى");
  expect(text).toContain("قهوة");
  expect(text).not.toContain("- الوجبات ·");
  expect(report.blocks[1]?.charts[0]?.values).toEqual([81.6, 80]);
  expect(
    markdown(
      buildReport(data, { ...options, selection: ["الوزن"], anonymous: false }),
    ),
  ).toContain("هوية خاصة");
  expect(
    markdown(buildReport(data, { ...options, selection: ["الوزن"] })),
  ).not.toContain("دواء تجريبي");
  expect(periodRange("آخر 7 أيام", date, range).start).toBe("2026-02-23");
  expect(periodRange("آخر 30 يومًا", date, range).start).toBe("2026-01-31");
  expect(compareRanges("شهر بشهر", date, range, range).previous).toEqual({
    start: "2026-02-01",
    end: "2026-02-28",
  });
  expect(compareRanges("أسبوع بأسبوع", date, range, range).previous).toEqual({
    start: "2026-02-16",
    end: "2026-02-22",
  });
});

test("creation date uses Riyadh midnight independently of a historical period", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-04-08T21:00:00.000Z"));
    const report = buildReport(
      {
        bp: [],
        weights: [],
        meds: [],
        logs: [],
        changes: [],
        fasts: [],
        extra: [],
      },
      {
        type: "تقرير",
        selection: sections,
        range: { start: "2026-02-01", end: "2026-02-28" },
        anonymous: true,
      },
    );
    expect(report.generatedOn).toBe("2026-04-09");
    expect(markdown(report).split("\n").slice(1, 3)).toEqual([
      "تاريخ إنشاء التقرير · 2026-04-09",
      "فترة التقرير · 2026-02-01 – 2026-02-28 · توقيت الرياض",
    ]);
  } finally {
    vi.useRealTimers();
  }
});
test("appVersion is descriptive but included in the authenticated backup body", async () => {
  await seed();
  const { checksum, ...body } = JSON.parse(await exportBackup(db));
  body.appVersion = "1.0.0";
  await expect(
    inspectBackup(JSON.stringify({ ...body, checksum })),
  ).rejects.toThrow();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(body)),
  );
  const valid = JSON.stringify({
    ...body,
    checksum: Buffer.from(digest).toString("hex"),
  });
  expect((await inspectBackup(valid)).appVersion).toBe("1.0.0");
  await expect(
    inspectBackup(JSON.stringify({ ...body, format: 2 })),
  ).rejects.toThrow();
});
test("arm is optional on new and restored records; invalid pressure and pulse cannot overwrite a reading", async () => {
  const input = {
    systolic: 120,
    diastolic: 80,
    pulse: 70,
    pressureUnit: "mmHg" as const,
    measuredAt: event,
  };
  const saved = await db.create("blood_pressure_records", input);
  for (const changes of [
    { systolic: 80 },
    { systolic: 70 },
    { diastolic: 0 },
    { pulse: -1 },
    { pulse: Number.NaN },
    { pulse: Infinity },
    { pulse: 301 },
    { pulse: 5000 },
  ]) {
    await expect(
      db.create("blood_pressure_records", { ...input, ...changes }),
    ).rejects.toThrow();
    await expect(
      db.update("blood_pressure_records", saved.id, { ...input, ...changes }),
    ).rejects.toThrow();
  }
  expect(await db.get("blood_pressure_records", saved.id)).toEqual(saved);
  const checked = await inspectBackup(await exportBackup(db));
  await db.update("blood_pressure_records", saved.id, {
    ...input,
    arm: "right",
  });
  await checked.restore(db);
  expect(
    (await db.get("blood_pressure_records", saved.id))?.arm,
  ).toBeUndefined();
  const data: Data = {
    bp: await db.list("blood_pressure_records"),
    weights: [],
    meds: [],
    logs: [],
    changes: [],
    fasts: [],
    extra: [],
  };
  const report = buildReport(data, {
    type: "تقرير",
    selection: [sections[0]!],
    range: { start: date, end: date },
    anonymous: true,
  });
  expect(markdown(report)).toContain("120/80 mmHg");
  expect(markdown(report)).toContain("الذراع غير محددة");
});
test("real 1.0.0 plain and encrypted fixtures restore identically, including correctable legacy readings", async () => {
  const { plain, encrypted } = await import("./fixtures/synthetic-1.0.0");
  const original = JSON.parse(plain);
  expect(original.appVersion).toBe("1.0.0");
  expect(
    original.stores.blood_pressure_records.some(
      (r: { pulse: number }) => r.pulse === 5000,
    ),
  ).toBe(true);
  for (const [file, password] of [
    [plain, undefined],
    [encrypted, "synthetic-fixture-only"],
  ] as const) {
    const preview = await inspectBackup(file, password);
    expect(preview.appVersion).toBe("1.0.0");
    await preview.restore(db);
    expect(JSON.parse(await exportBackup(db)).stores).toEqual(original.stores);
    const bad = (await db.list("blood_pressure_records")).find(
      (r) => r.pulse === 5000,
    )!;
    const { id, createdAt, updatedAt, deletedAt, ...values } = bad;
    await db.update("blood_pressure_records", id, {
      ...values,
      pulse: 72,
      systolic: 125,
    });
    expect(await db.get("blood_pressure_records", id)).toMatchObject({
      arm: bad.arm,
      createdAt,
      pulse: 72,
      systolic: 125,
    });
    expect(updatedAt).toBeDefined();
    expect(deletedAt).toBeUndefined();
  }
});

test("legacy values remain visible and each series excludes only its own invalid measurements until correction", async () => {
  const bp = {
    systolic: 220,
    diastolic: 130,
    pulse: 70,
    oxygenPercent: 88,
    pressureUnit: "mmHg",
    measuredAt: event,
  } as const;
  await db.create("blood_pressure_records", bp);
  const second = await db.create("blood_pressure_records", {
    ...bp,
    systolic: 120,
    diastolic: 80,
    measuredAt: earlier,
    oxygenPercent: 98,
  });
  const third = await db.create("blood_pressure_records", {
    ...bp,
    measuredAt: "2026-03-01T10:00:00.000Z",
    systolic: 110,
    diastolic: 75,
    pulse: 80,
    oxygenPercent: 99,
  });
  const initial = await db.create("weight_records", {
    weight: 90,
    unit: "kg",
    measuredAt: earlier,
  });
  await db.create("weight_records", {
    weight: 80,
    unit: "kg",
    measuredAt: event,
  });
  const { database, version, exportedAt, stores } = JSON.parse(
    await exportBackup(db),
  );
  stores.blood_pressure_records.find(
    (r: { id: string }) => r.id === second.id,
  ).oxygenPercent = 1;
  Object.assign(
    stores.blood_pressure_records.find(
      (r: { id: string }) => r.id === third.id,
    ),
    { pulse: 5000, systolic: 4000 },
  );
  stores.weight_records.find(
    (r: { id: string }) => r.id === initial.id,
  ).weight = 9000;
  const preview = await inspectBackup(
    JSON.stringify({ database, version, exportedAt, stores }),
  );
  await preview.restore(db);
  const report = async () =>
    buildReport(
      {
        bp: await db.list("blood_pressure_records"),
        weights: await db.list("weight_records"),
        meds: [],
        logs: [],
        changes: [],
        fasts: [],
        extra: [],
      },
      {
        type: "تقرير",
        selection: sections.slice(0, 2),
        range: { start: "", end: date },
        anonymous: true,
      },
    );
  const old = await report();
  const [pressure, weight] = old.blocks;
  expect(pressure!.rows).toHaveLength(3);
  expect(pressure!.charts.map((c) => c.values)).toEqual([
    [120, 220],
    [80, 130],
    [70, 70],
    [88, 99],
  ]);
  expect(pressure!.charts[0]!.labels).toHaveLength(2);
  expect(pressure!.metrics.map((m) => m.value)).toEqual([170, 105, 70, 93.5]);
  expect(pressure!.notes).toHaveLength(3);
  expect(weight!.charts).toHaveLength(0);
  expect(weight!.metrics[0]!.value).toBe(80);
  expect(weight!.notes).toHaveLength(1);
  expect(markdown(old)).toContain("راجع الإدخال");
  expect(markdown(old)).toContain("مرتفع جدًا");
  expect(markdown(old)).toContain("الأكسجين منخفض");
  expect(markdown(old)).toContain("الأكسجين · قيم مستبعدة: 1");
  await db.update("blood_pressure_records", second.id, {
    ...bp,
    measuredAt: earlier,
    systolic: 120,
    diastolic: 80,
    oxygenPercent: 98,
  });
  await db.update("blood_pressure_records", third.id, {
    ...bp,
    measuredAt: third.measuredAt,
    systolic: 110,
    diastolic: 75,
    pulse: 80,
    oxygenPercent: 99,
  });
  await db.update("weight_records", initial.id, {
    weight: 90,
    unit: "kg",
    measuredAt: earlier,
  });
  const fixed = await report();
  expect(fixed.blocks[0]!.charts[0]!.values).toEqual([120, 220, 110]);
  expect(fixed.blocks[0]!.metrics[3]!.value).toBe(95);
  expect(fixed.blocks[1]!.charts[0]!.values).toEqual([90, 80]);
  expect(markdown(fixed)).not.toContain("مستبعدة");
});

test("paired readings are atomic, opposite, original and counted once after backup restoration", async () => {
  const bp = {
    systolic: 126,
    diastolic: 82,
    pulse: 72,
    pressureUnit: "mmHg",
    measuredAt: earlier,
    arm: "right",
  } as const;
  const first = await db.create("blood_pressure_records", bp);
  await expect(db.pairPressure(first.id, bp)).rejects.toThrow();
  const other = {
    ...bp,
    arm: "left",
    systolic: 118,
    diastolic: 78,
    measuredAt: event,
  } as const;
  await expect(
    db.pairPressure(first.id, { ...other, oxygenPercent: 1 }),
  ).rejects.toThrow();
  expect(await db.list("blood_pressure_records")).toEqual([first]);
  const attempts = await Promise.allSettled([
    db.pairPressure(first.id, other),
    db.pairPressure(first.id, other),
  ]);
  expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
  const backup = await inspectBackup(await exportBackup(db));
  await db.clearAll();
  await backup.restore(db);
  const rows = await db.list("blood_pressure_records");
  expect(rows).toHaveLength(2);
  expect(rows[0]!.comparisonId).toBeTruthy();
  expect(rows[1]!.comparisonId).toBe(rows[0]!.comparisonId);
  expect(rows.find((r) => r.id === first.id)).toMatchObject(bp);
  const report = buildReport(
    {
      bp: rows,
      weights: [],
      meds: [],
      logs: [],
      changes: [],
      fasts: [],
      extra: [],
    },
    {
      type: "تقرير",
      selection: [sections[0]!],
      range: { start: "", end: date },
      anonymous: true,
    },
  );
  expect(report.blocks[0]!.rows).toHaveLength(2);
  expect(report.blocks[0]!.metrics.map((m) => m.value)).toEqual([122, 80, 72]);
  await db.update("blood_pressure_records", first.id, { ...bp, pulse: 76 });
  expect((await db.get("blood_pressure_records", first.id))!.comparisonId).toBe(
    rows[0]!.comparisonId,
  );
  await db.remove("blood_pressure_records", first.id);
  expect(
    (await db.list("blood_pressure_records"))[0]!.comparisonId,
  ).toBeUndefined();
});

test("adult weight bounds apply to kg and lb on creation and editing", async () => {
  const valid = { weight: 80, unit: "kg", measuredAt: event } as const;
  const saved = await db.create("weight_records", valid);
  for (const unit of ["kg", "lb"] as const) {
    const factor = unit === "lb" ? 0.45359237 : 1;
    for (const kg of [1, 9.99, 700.01, 9000]) {
      const input = { ...valid, unit, weight: kg / factor };
      await expect(db.create("weight_records", input)).rejects.toThrow();
      await expect(
        db.update("weight_records", saved.id, input),
      ).rejects.toThrow();
    }
    for (const kg of [10, 80, 700]) {
      const input = { ...valid, unit, weight: kg / factor };
      expect(await db.update("weight_records", saved.id, input)).toMatchObject(
        input,
      );
    }
  }
});
