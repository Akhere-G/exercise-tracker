self.addEventListener("push", (event) => {
  if (!event.data) return 

  try {
    const data = event.data.json();
    
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.message,
        icon: new URL("/icon.png", self.location.origin).href, 
        badge: new URL("/badge.png", self.location.origin).href, 
        vibrate: [100, 50, 100],
        // Rest alerts replace each other and open the workout when tapped.
        ...(data.kind === "rest" ? { tag: "rest-timer", renotify: true } : {}),
        data: { url: data.kind === "rest" ? "/workouts/active" : "/" },
      })
    );
  } catch (error) {
    console.error("Error parsing push notification data:", error);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((open) => {
        const existing = open.find((client) => "focus" in client);
        if (!existing) return clients.openWindow(url);
        // A reminder only brings the app forward; a rest alert returns to the workout.
        if (url === "/") return existing.focus();
        return existing
          .navigate(url)
          .then((client) => (client || existing).focus())
          .catch(() => existing.focus());
      })
  );
});
