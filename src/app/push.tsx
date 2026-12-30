import { useEffect, useState } from "react";
import { Toggle } from "./ui";
import { useApp } from "./model";
import { demo } from "./data";
import { pushSchedule, type PushKind } from "./push-schedule";

const deviceKey = "pulse.push-device";
const pendingKey = "pulse.push-cancel";
const privacyKey = "pulse.push-private";
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function supported() {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}
function permission() {
  return supported() ? Notification.permission : "unsupported";
}
async function request(token: string, body?: string, enrollment?: string) {
  const response = await fetch("/push", {
    method: body ? "PUT" : "DELETE",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(enrollment !== undefined ? { "X-Pulse-Enrollment": enrollment } : {}),
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 403 && body && enrollment === undefined)
    throw new Error("revoked");
  if (response.status === 429 || response.status >= 500)
    throw new TransientSyncError();
  if (response.status !== 204) throw new Error("Push sync failed");
}
class TransientSyncError extends Error {}

async function syncSchedule(
  token: string,
  body: string,
  current: () => boolean,
) {
  for (let attempt = 0; current(); attempt++) {
    try {
      await request(token, body);
      return;
    } catch (error) {
      const retryable =
        error instanceof TransientSyncError ||
        error instanceof TypeError ||
        (error instanceof DOMException &&
          ["TimeoutError", "AbortError"].includes(error.name));
      if (!retryable || attempt >= 2) throw error;
      if (!current()) return;
      await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
    }
  }
}
// Serialize updates and revocation so an earlier write cannot re-enable a disabled device.
let operations = Promise.resolve();
function serial(action: () => Promise<void>) {
  const next = operations.then(action, action);
  operations = next.catch(() => {});
  return next;
}
export function cancelPush() {
  const token = read(deviceKey) ?? read(pendingKey);
  if (!token) return Promise.resolve();
  localStorage.setItem(pendingKey, token);
  localStorage.removeItem(deviceKey);
  return serial(async () => {
    const subscription = await navigator.serviceWorker
      ?.getRegistration()
      .then((r) => r?.pushManager?.getSubscription())
      .catch(() => undefined);
    await subscription?.unsubscribe().catch(() => false);
    await request(token);
    localStorage.removeItem(pendingKey);
  });
}
export function usePush() {
  const { data, prefs, state, go, open } = useApp();
  const [access, setAccess] = useState(permission);
  const [key, setKey] = useState(() => read(deviceKey));
  const [pending, setPending] = useState(() => !!read(pendingKey));
  const [hidden, setHidden] = useState(() => read(privacyKey) === "1");
  const [sync, setSync] = useState<"ready" | "sending" | "failed">("ready");
  const [config, configure] = useState<{
    publicKey: string;
    pairing?: boolean;
    registration: ServiceWorkerRegistration;
  }>();
  const [resume, refresh] = useState(0);
  const [previous, setPrevious] = useState(
    () => !!read(deviceKey) || !!read("pulse.push-revoked"),
  );
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const ready = state === "التخزين المحلي جاهز" && !demo;
  useEffect(() => {
    const route = (kind: PushKind) => {
      if (kind === "fasting") go("نمط الحياة", "الصيام المتقطع");
      if (kind === "injection") go("الأدوية", "الحقن");
      if (kind === "medication") go("الأدوية");
      if (kind === "pressure") go("الصحة", "الضغط");
      if (kind === "weight") go("الصحة", "الوزن");
      if (kind === "water") go("نمط الحياة", "شرب الماء");
      if (kind === "backup") open("نسخة احتياطية");
    };
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "pulse-reminder") route(e.data.kind);
    };
    const onHash = () => {
      if (!location.hash.startsWith("#reminder=")) return;
      route(location.hash.slice(10) as PushKind);
      history.replaceState(null, "", location.pathname + location.search);
    };
    onHash();
    navigator.serviceWorker?.addEventListener("message", onMessage);
    window.addEventListener("hashchange", onHash);
    return () => {
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  function reload() {
    setAccess(permission());
    setKey(read(deviceKey));
    setPending(!!read(pendingKey));
    setHidden(read(privacyKey) === "1");
    refresh((x) => x + 1);
  }
  useEffect(() => {
    function wake() {
      if (document.visibilityState === "visible") reload();
    }
    function onStorage(e: StorageEvent) {
      if (e.key === deviceKey || e.key === pendingKey || e.key === privacyKey)
        reload();
    }
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  useEffect(() => {
    if (!ready || !supported() || demo) return;
    let current = true;
    if (!key)
      Promise.all([
        navigator.serviceWorker.ready,
        fetch("/push/config", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        }).then((r) => r.json()),
      ])
        .then(([registration, c]) => {
          if (current && typeof c.publicKey === "string")
            configure({ ...c, registration });
        })
        .catch(() => {
          if (current) configure(undefined);
        });
    return () => {
      current = false;
    };
  }, [ready, key, resume]);
  const stop = async () => {
    setBusy(true);
    try {
      const cancellation = cancelPush();
      setKey(null);
      setPending(!!read(pendingKey));
      await cancellation;
      setSync("ready");
    } catch {
      setSync("failed");
    } finally {
      setBusy(false);
      setPending(!!read(pendingKey));
    }
  };
  useEffect(() => {
    if (!ready) return;
    if (pending || (key && access !== "granted")) {
      if (key) {
        setPrevious(true);
        localStorage.setItem("pulse.push-revoked", "1");
      }
      void stop();
      return;
    }
    if (!key) return;
    let current = true;
    setSync("sending");
    void serial(async () => {
      if (read(deviceKey) !== key || !current) return;
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) {
        setPrevious(true);
        void stop();
        return;
      }
      const jobs = prefs.remind
        ? pushSchedule(data, prefs.rules, Date.now())
        : [];
      const { endpoint, keys } = sub.toJSON();
      await syncSchedule(
        key,
        JSON.stringify({
          subscription: { endpoint, keys },
          hidden: hidden || prefs.hide,
          jobs,
        }),
        () => current && read(deviceKey) === key && !read(pendingKey),
      );
    })
      .then(() => {
        if (current) setSync("ready");
      })
      .catch((error) => {
        if (!current) return;
        if (error.message === "revoked") void stop();
        else setSync("failed");
      });
    return () => {
      current = false;
    };
  }, [ready, key, pending, access, resume, data, prefs, hidden]);
  async function enable() {
    if (!config || busy || pending) return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setAccess(result);
      if (result !== "granted") return;
      const sub = await config.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: config.publicKey,
      });
      const token = Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
      localStorage.setItem(deviceKey, token);
      const { endpoint, keys } = sub.toJSON();
      const jobs = prefs.remind
        ? pushSchedule(data, prefs.rules, Date.now())
        : [];
      await serial(() =>
        request(
          token,
          JSON.stringify({
            subscription: { endpoint, keys },
            hidden: hidden || prefs.hide,
            jobs,
          }),
          code.trim(),
        ),
      );
      setCode("");
      localStorage.removeItem("pulse.push-revoked");
      setKey(token);
      setPrevious(true);
      setSync("ready");
    } catch {
      if (read(deviceKey)) await stop();
      setAccess(permission());
      setSync("failed");
    } finally {
      setBusy(false);
    }
  }
  return {
    key,
    access,
    pending,
    hidden,
    config,
    busy,
    enable,
    stop,
    code,
    setCode,
    previous,
    sync,
    reload,
    privacy: (value: boolean) => {
      localStorage.setItem(privacyKey, value ? "1" : "0");
      setHidden(value);
    },
  };
}
export function PushSettings({ push }: { push: ReturnType<typeof usePush> }) {
  const { prefs } = useApp();
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = matchMedia("(display-mode: standalone)").matches;
  const needsInstall = ios && !standalone;
  return (
    <section className="reminder-settings">
      <h3>إشعارات الآيفون</h3>
      <small>
        أضف PulseCore إلى الشاشة الرئيسية وافتحه من الأيقونة. يعتمد وصول الإشعار
        على الاتصال وإعدادات iOS وقد يتأخر. تبقى التذكيرات الداخلية متاحة.
      </small>
      <small>
        يُرسل اشتراك الجهاز ونوع التذكير وموعده فقط. تُحفظ الأسماء والجرعات
        والقياسات محليًا.
      </small>
      <p role="status">
        {push.pending
          ? "إلغاء الجدولة بانتظار المزامنة"
          : push.access === "denied"
            ? (push.previous
                ? "أُوقفت الإشعارات من إعدادات الآيفون"
                : "رُفض إذن الإشعارات") +
              " · راجع الإعدادات ← الإشعارات ← PulseCore"
            : needsInstall
              ? "افتح التطبيق من الشاشة الرئيسية للتفعيل"
              : push.access === "unsupported"
                ? "الإشعارات غير مدعومة هنا"
                : push.key
                  ? push.sync === "failed"
                    ? "تعذّرت المزامنة · قد تبقى المواعيد السابقة"
                    : push.sync === "sending"
                      ? "جارٍ تحديث المواعيد…"
                      : "الإشعارات مفعّلة"
                  : push.sync === "failed"
                    ? "تعذّر التفعيل. تحقّق من الاتصال ورمز التفعيل"
                    : push.config
                      ? "الإشعارات متوقفة"
                      : "خدمة الإرسال غير متاحة حاليًا"}
      </p>
      {push.config?.pairing && !push.key && (
        <label>
          رمز تفعيل الجهاز
          <input
            value={push.code}
            onChange={(e) => push.setCode(e.target.value)}
            autoComplete="off"
            type="password"
          />
        </label>
      )}
      {push.key ? (
        <button className="soft" disabled={push.busy} onClick={push.stop}>
          إيقاف إشعارات الآيفون
        </button>
      ) : (
        <button
          className="primary"
          disabled={
            push.busy ||
            push.pending ||
            needsInstall ||
            !push.config ||
            push.access === "denied" ||
            !!(push.config.pairing && !push.code)
          }
          onClick={push.enable}
        >
          تفعيل إشعارات الآيفون
        </button>
      )}
      {(push.pending || push.sync === "failed") && (
        <button className="link" onClick={push.reload}>
          إعادة المحاولة
        </button>
      )}
      <Toggle
        label="إخفاء تفاصيل إشعارات شاشة القفل"
        on={push.hidden || prefs.hide}
        set={(value) => {
          if (!prefs.hide) push.privacy(value);
        }}
      />
      {prefs.hide && (
        <small>إخفاء القياسات يفعّل إخفاء تفاصيل الإشعارات أيضًا.</small>
      )}
    </section>
  );
}
