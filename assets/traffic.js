// Public pages only. Never load on forms, booking, clinical tools or unrecognized paths.
(() => {
  const pages = ["/", "/plus/", "/plus/workouts/", "/providers/", "/headache-diary/"];
  if (location.origin !== 'https://embertracker.app' || !pages.includes(location.pathname)) return;
  if (window.top !== window || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;

  // The beacon can include the preceding path. Skip visits from private workflows.
  if (document.referrer) {
    const from = new URL(document.referrer);
    if (from.origin === location.origin ? !pages.includes(from.pathname) : from.pathname !== '/') return;
  }

  const script = document.createElement('script');
  script.type = 'module';
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  script.dataset.cfBeacon = JSON.stringify({ token: '271617cce347433590c225c574fea9ee', spa: false });
  document.body.appendChild(script);
})();
