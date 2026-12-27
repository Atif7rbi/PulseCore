export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  let event: MouseEvent | undefined;
  link.addEventListener(
    "click",
    (e) => {
      event = e;
    },
    { once: true },
  );
  try {
    link.click();
    if (!event || event.defaultPrevented) throw new Error("تعذّر بدء التنزيل");
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
