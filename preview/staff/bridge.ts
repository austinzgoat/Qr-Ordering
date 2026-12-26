/**
 * The customer page sits in a frame, as it would on a phone, and the server runs in the page around it. These two
 * ends carry its requests, the answers and the live connection between them, like the internet does on the real site.
 */
import type { Server } from "./browser.ts";
import { files } from "./server/files.ts";

type Asked = { id: number } & ({ path: string; method: string; body?: string } | { stop: true });
type Answered = { file: string; bytes: Uint8Array } | ({ id: number } & ({ status: number; type: string } | { part: Uint8Array } | { end: true }));

/** In the page with the server. */
export function answerFrame(server: Server) {
  const running = new Map<number, ReadableStreamDefaultReader<Uint8Array>>();
  const given = new Set<string>();
  addEventListener("message", ({ data, source }: MessageEvent<Asked>) => {
    if (!source || source === window || typeof data?.id !== "number") return;
    const { id } = data;
    const say = (answer: Answered) => source.postMessage(answer, { targetOrigin: "*" });
    if ("stop" in data) return void running.get(id)?.cancel();
    void (async () => {
      const { path, method, body: sent } = data;
      const { status, headers, body } = await server(new Request(`https://preview.invalid${path}`, { method, body: sent, headers: { "Content-Type": "application/json" } }));
      // Uploaded pictures first: the answer may be the menu that shows them.
      for (const [file, bytes] of files) if (!given.has(file)) given.add(file) && say({ file, bytes });
      say({ id, status, type: headers.get("Content-Type") ?? "" });
      if (body) {
        const reader = body.getReader();
        running.set(id, reader);
        for (let next = await reader.read(); !next.done; next = await reader.read()) say({ id, part: next.value });
        running.delete(id);
      }
      say({ id, end: true });
    })();
  });
}

/** In the frame. */
export function askOutside(): Server {
  const waiting = new Map<number, { begin: (status: number, type: string) => void; body: ReadableStreamDefaultController<Uint8Array> }>();
  let last = 0;
  const say = (question: Asked) => parent.postMessage(question, "*");
  addEventListener("message", ({ data, source }: MessageEvent<Answered>) => {
    if (source !== parent) return;
    if ("file" in data) return void files.set(data.file, data.bytes);
    const asked = waiting.get(data.id);
    if (!asked) return;
    if ("status" in data) asked.begin(data.status, data.type);
    else if ("part" in data) asked.body.enqueue(data.part);
    else {
      waiting.delete(data.id);
      asked.body.close();
    }
  });
  return async (request) => {
    const id = ++last;
    const { pathname, search } = new URL(request.url);
    const sent = request.method === "GET" ? undefined : await request.text();
    return new Promise((answer) => {
      const stream = new ReadableStream<Uint8Array>({
        start(body) {
          waiting.set(id, { body, begin: (status, type) => answer(new Response(stream, { status, headers: { "Content-Type": type } })) });
        },
        cancel() {
          waiting.delete(id);
          say({ id, stop: true });
        },
      });
      say({ id, path: pathname + search, method: request.method, body: sent });
    });
  };
}
