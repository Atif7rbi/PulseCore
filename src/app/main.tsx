import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { LocalRecords } from "../db/database";
import { version } from "../../package.json";
import "../styles/main.css";
const storage = new LocalRecords();
function App() {
  const [message, setMessage] = useState("جارٍ فتح التخزين المحلي…");
  useEffect(() => {
    storage
      .open()
      .then(() => setMessage("التخزين المحلي جاهز"))
      .catch(() =>
        setMessage(
          "تعذّر فتح التخزين المحلي. تحقق من إعدادات المتصفح والمساحة المتاحة.",
        ),
      );
  }, []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6">
      <header className="flex items-center gap-3">
        <img src="/icons/pulse-192.png" width="52" height="52" alt="" />
        <h1 className="text-3xl font-semibold" dir="ltr">
          PulseCore
        </h1>
        <span className="ms-auto text-sm" dir="ltr">
          v{version}
        </span>
      </header>
      <section className="rounded-3xl bg-[#182C3D] p-6 leading-8">
        <h2 className="mb-2 text-xl font-semibold text-[#36DFB1]">
          بياناتك على جهازك
        </h2>
        <p>تُحفظ سجلاتك الصحية محليًا دون مزامنة سحابية.</p>
        <p
          role="status"
          className="mt-5 border-t border-white/15 pt-4 text-sm"
          data-persistence-supported={
            typeof navigator.storage?.persist === "function"
          }
        >
          {message}
        </p>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
