import { rangeTitle, warning, type Report } from "./report";

// A4 image pages preserve the browser's Arabic shaping and bidirectional layout.
function assemble(pages: Uint8Array[]) {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets = [0];
  let length = 0;
  function write(text: string) {
    const data = encoder.encode(text);
    parts.push(data);
    length += data.length;
  }
  function object(id: number, value: string) {
    offsets[id] = length;
    write(id + " 0 obj\n" + value + "\nendobj\n");
  }
  write("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    "<< /Type /Pages /Count " +
      pages.length +
      " /Kids [" +
      pages.map((_, i) => 3 + i * 3 + " 0 R").join(" ") +
      "] >>",
  );
  pages.forEach((image, i) => {
    const id = 3 + i * 3;
    object(
      id,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage " +
        (id + 1) +
        " 0 R >> >> /Contents " +
        (id + 2) +
        " 0 R >>",
    );
    offsets[id + 1] = length;
    write(
      id +
        1 +
        " 0 obj\n<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        image.length +
        " >>\nstream\n",
    );
    parts.push(new Uint8Array(image));
    length += image.length;
    write("\nendstream\nendobj\n");
    const command = "q 595 0 0 842 0 0 cm /PageImage Do Q";
    object(
      id + 2,
      "<< /Length " +
        command.length +
        " >>\nstream\n" +
        command +
        "\nendstream",
    );
  });
  const index = length;
  write("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1))
    write(String(offset).padStart(10, "0") + " 00000 n \n");
  write(
    "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      index +
      "\n%%EOF\n",
  );
  return new Blob(parts, { type: "application/pdf" });
}
export async function pdf(report: Report) {
  const font = (size: number, bold = false) =>
    (bold ? 600 : 400) +
    " " +
    size +
    'px "IBM Plex Sans Arabic", Arial, sans-serif';
  await Promise.all([
    document.fonts.load(font(24), "العربية"),
    document.fonts.load(font(24, true), "العربية"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1190;
  canvas.height = 1684;
  const c = canvas.getContext("2d")!;
  const pages: Uint8Array[] = [];
  let y = 0;
  function isolate(value: string) {
    return value.replace(
      /(?:BMI |SpO₂ )?[+-]?\d+(?:[./:-]\d+)*(?: (?:mmHg|bpm|kg\/m²|kg|lb|mg\/dL|mg|mi|km|cm|in|U\/L|g\/dL))?%?/g,
      (match) => "\u2066" + match + "\u2069",
    );
  }
  function text(
    value: string,
    x: number,
    base: number,
    size = 23,
    bold = false,
    ink = "#162e40",
    ltr = false,
  ) {
    c.font = font(size, bold);
    c.direction = ltr ? "ltr" : "rtl";
    c.textAlign = ltr ? "left" : "right";
    c.fillStyle = ink;
    c.fillText(ltr ? value : isolate(value), x, base);
  }
  function finish() {
    text(
      "PulseCore  ·  " + (pages.length + 1),
      65,
      1625,
      20,
      true,
      "#506778",
      true,
    );
    const encoded = canvas.toDataURL("image/jpeg", 0.96).split(",")[1]!;
    pages.push(Uint8Array.from(atob(encoded), (v) => v.charCodeAt(0)));
  }
  function start() {
    if (y) finish();
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 1190, 1684);
    text("PulseCore", 65, 91, 32, true, "#006c56", true);
    text(report.type, 1125, 91, 34, true);
    text(
      "تاريخ إنشاء التقرير · " + report.generatedOn,
      1125,
      139,
      23,
      false,
      "#40596a",
    );
    text("فترة التقرير · توقيت الرياض", 570, 139, 21, false, "#40596a");
    text(rangeTitle(report.range), 65, 139, 23, false, "#40596a", true);
    c.fillStyle = "#006c56";
    c.fillRect(65, 164, 1060, 3);
    y = 188;
  }
  function space(h: number) {
    if (y + h > 1578) start();
  }
  function wrap(value: string, width: number, size = 23, bold = false) {
    c.font = font(size, bold);
    const lines: string[] = [];
    let line = "";
    for (const word of value.split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (c.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (c.measureText(line + char).width > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function paragraph(value: string, bold = false) {
    for (const line of wrap(value, 1040, 23, bold)) {
      space(37);
      text(line, 1115, y + 29, 23, bold);
      y += 37;
    }
  }
  function heading(title: string) {
    space(175);
    c.fillStyle = "#e6f6f1";
    c.fillRect(65, y, 1060, 57);
    text(title, 1105, y + 38, 27, true, "#006c56");
    y += 62;
  }
  function tableHeader() {
    space(90);
    text("التاريخ", 1105, y + 29, 21, true, "#006c56");
    text("التفاصيل", 805, y + 29, 21, true, "#006c56");
    y += 39;
  }
  function row(date: string, details: string) {
    const lines = wrap(details, 744);
    for (const [i, line] of lines.entries()) {
      const newPage = y + 43 > 1578;
      if (newPage) {
        start();
        tableHeader();
      }
      if (!i || newPage) text(date, 845, y + 29, 21, false, "#40596a", true);
      text(line, 805, y + 29);
      y += 39;
    }
    c.fillStyle = "#d6e2e6";
    c.fillRect(65, y, 1060, 1);
    y += 7;
  }
  start();
  if (report.identity) paragraph(report.identity, true);
  paragraph(warning);
  if (report.previous) paragraph("المقارنة · " + rangeTitle(report.previous));
  for (const block of report.blocks) {
    heading(block.title);
    block.summary.forEach((item) => paragraph(item, true));
    for (const chart of block.charts) {
      space(172);
      text(chart.label, 1105, y + 32, 22, true);
      const low = Math.min(...chart.values),
        high = Math.max(...chart.values);
      c.strokeStyle = "#006c56";
      c.lineWidth = 3;
      const pointX = (i: number) => 80 + (i * 720) / (chart.values.length - 1);
      c.beginPath();
      chart.values.forEach((value, i) =>
        c.lineTo(pointX(i), y + 103 - ((value - low) * 77) / (high - low || 1)),
      );
      c.stroke();
      text(String(high), 905, y + 35, 19, false, "#506778");
      text(String(low), 905, y + 107, 19, false, "#506778");
      const ticks = Math.min(5, chart.labels.length);
      const dates = new Set<string>();
      for (let i = 0; i < ticks; i++) {
        const index = Math.round((i * (chart.labels.length - 1)) / (ticks - 1));
        const date = chart.labels[index]!.slice(0, 10);
        if (dates.has(date)) continue;
        dates.add(date);
        const x = pointX(index);
        const left = Math.max(65, Math.min(x - 55, 745));
        c.fillStyle = "#506778";
        c.fillRect(x, y + 111, 2, 8);
        text(date, left, y + 143, 19, false, "#40596a", true);
      }
      y += 168;
    }
    for (const [label, part] of [
      ["الفترة المحددة", block],
      ["المقارنة", block.prior],
    ] as const) {
      if (!part) continue;
      if (report.previous) paragraph(label, true);
      if (!part.rows.length) paragraph("لا توجد سجلات في هذه الفترة");
      else tableHeader();
      for (const line of part.rows) row(line.date, line.details);
      part.notes.forEach((item) => paragraph(item));
    }
    y += 16;
  }
  finish();
  return assemble(pages);
}
