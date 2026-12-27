import { useEffect, useState } from "react";

export function UpdateNotice() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    const workers = navigator.serviceWorker;
    if (!workers) return;
    let registration: ServiceWorkerRegistration | undefined;
    let observed: ServiceWorker | null = null;
    let disposed = false;

    function sync() {
      if (!registration || disposed) return;
      const next = registration.installing ?? registration.waiting;
      if (observed !== next) {
        observed?.removeEventListener("statechange", sync);
        observed = next;
        observed?.addEventListener("statechange", sync);
      }
      const pending = registration.waiting;
      setWaiting(pending?.state === "installed" ? pending : null);
    }

    function check() {
      if (document.visibilityState !== "visible") return;
      sync();
      if (registration && navigator.onLine && !registration.waiting)
        void registration.update().catch(() => {
          // Offline checks can fail. The active worker continues serving the app.
        });
    }

    void workers.ready.then((current) => {
      if (disposed) return;
      registration = current;
      current.addEventListener("updatefound", sync);
      sync();
    });
    workers.addEventListener("controllerchange", sync);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 60 * 60 * 1000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      workers.removeEventListener("controllerchange", sync);
      registration?.removeEventListener("updatefound", sync);
      observed?.removeEventListener("statechange", sync);
    };
  }, []);

  if (!waiting || waiting === dismissed) return null;
  return (
    <aside className="notice update-notice">
      <span aria-live="polite">
        تحديث جاهز. احفظ مدخلاتك، ثم أغلق جميع نوافذ PulseCore وأعد فتحه لتطبيق
        التحديث.
      </span>
      <button onClick={() => setDismissed(waiting)}>لاحقًا</button>
    </aside>
  );
}
