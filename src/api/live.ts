const RETRY_MS = 2_500;
/** The server pings every 20 s. A longer silence means the connection was lost without anyone noticing. */
const SILENCE_MS = 50_000;

/** Keeps a live connection to the server open, whatever the wifi or a sleeping screen does to it. */
export function listen(url: string, on: Record<string, (data: string) => void>, onConnection: (live: boolean) => void): () => void {
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let lastHeard = Date.now();

  const connect = () => {
    clearTimeout(retry);
    source?.close();
    lastHeard = Date.now();
    const current = new EventSource(url);
    source = current;
    current.addEventListener("open", () => onConnection(true));
    current.addEventListener("ping", () => (lastHeard = Date.now()));
    for (const [name, listener] of Object.entries(on)) {
      current.addEventListener(name, (event) => {
        lastHeard = Date.now();
        listener((event as MessageEvent<string>).data);
      });
    }
    current.addEventListener("error", () => {
      onConnection(false);
      if (current.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
    });
  };

  const check = () => {
    if (document.visibilityState === "visible" && Date.now() - lastHeard > SILENCE_MS) connect();
  };
  const watchdog = setInterval(check, 10_000);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", connect);
  connect();
  return () => {
    clearInterval(watchdog);
    clearTimeout(retry);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", connect);
    source?.close();
  };
}
