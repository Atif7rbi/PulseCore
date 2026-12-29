const kinds = [
  "medication",
  "injection",
  "fasting",
  "pressure",
  "weight",
  "water",
  "backup",
];
self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    /* Show a generic reminder for an empty payload. */
  }
  const kind = kinds.includes(message?.kind) ? message.kind : "home";
  event.waitUntil(
    self.registration.showNotification("PulseCore", {
      body: typeof message?.body === "string" ? message.body : "لديك تذكير",
      icon: "/icons/pulse-192.png",
      tag: "pulse-" + kind + "-" + (message?.at ?? Date.now()),
      data: { kind },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const kind = event.notification.data?.kind;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = windows.find((w) => new URL(w.url).pathname === "/");
      if (client) {
        client.postMessage({ type: "pulse-reminder", kind });
        return client.focus();
      }
      return self.clients.openWindow("/#reminder=" + encodeURIComponent(kind));
    })(),
  );
});
