/** What the staff screens expect from the browser and the server, made to work inside a page that has neither a server nor a printer. */
import { typeOf } from "../../server/pictures.ts";
import paperStyles from "../../src/staff/print.module.css";
import { files } from "./server/files.ts";
import styles from "./staff.module.css";

type Server = (request: Request) => Response | Promise<Response>;

const HERE = "https://preview.invalid";

/** Requests and the live connection go to the server that runs in this page. */
export function connectTo(server: Server) {
  const elsewhere = window.fetch.bind(window);
  window.fetch = async (input, init) =>
    typeof input === "string" && input.startsWith("/api/") ? server(new Request(HERE + input, init)) : elsewhere(input, init);

  class LiveConnection extends EventTarget {
    static readonly CLOSED = 2;
    readyState = 0;
    private reader?: ReadableStreamDefaultReader<string>;

    constructor(address: string) {
      super();
      void this.listen(address);
    }

    close() {
      this.readyState = LiveConnection.CLOSED;
      void this.reader?.cancel();
    }

    private async listen(address: string) {
      const { ok, body } = await server(new Request(HERE + address));
      if (ok && body && this.readyState !== LiveConnection.CLOSED) {
        this.readyState = 1;
        this.dispatchEvent(new Event("open"));
        this.reader = body.pipeThrough(new TextDecoderStream()).getReader();
        let text = "";
        for (let part = await this.reader.read(); !part.done; part = await this.reader.read()) {
          const messages = (text + part.value).split("\n\n");
          text = messages.pop()!;
          for (const message of messages) {
            const name = /^event: (.*)$/m.exec(message)?.[1] ?? "message";
            const data = [...message.matchAll(/^data: ?(.*)$/gm)].map(([, line]) => line).join("\n");
            this.dispatchEvent(new MessageEvent(name, { data }));
          }
        }
      }
      if (this.readyState === LiveConnection.CLOSED) return;
      this.readyState = LiveConnection.CLOSED;
      this.dispatchEvent(new Event("error"));
    }
  }
  Object.assign(window, { EventSource: LiveConnection });
}

/** Pictures sit next to this page, not at the root of a domain, and uploaded ones are only in memory. */
export function findPictures() {
  const uploads = new Map<string, string>();
  const find = (address: string) => {
    const bytes = files.get(address.replace("/uploads/", ""));
    if (!bytes) return address.startsWith("/") ? `.${address}` : address;
    if (!uploads.has(address)) uploads.set(address, URL.createObjectURL(new Blob([bytes as BlobPart], { type: typeOf(bytes) })));
    return uploads.get(address)!;
  };
  const found = {
    src: find,
    srcset: (set: string) => set.split(", ").map((one) => one.replace(/^\S+/, find)).join(", "),
  };
  const image = HTMLImageElement.prototype;
  const setAttribute = image.setAttribute;
  image.setAttribute = function (name, value) {
    const how = found[name.toLowerCase() as keyof typeof found];
    setAttribute.call(this, name, how ? how(value) : value);
  };
  for (const name of ["src", "srcset"] as const) {
    const usual = Object.getOwnPropertyDescriptor(image, name)!;
    Object.defineProperty(image, name, { ...usual, set(value: string) { usual.set!.call(this, found[name](value)); } });
  }
}

function show(title: string, text: string, content: HTMLElement, onClose?: () => void) {
  const dialog = document.createElement("dialog");
  dialog.className = styles.dialog!;
  dialog.setAttribute("aria-label", title);
  const close = Object.assign(document.createElement("button"), { type: "button", textContent: "Close" });
  const [head, words, desk] = [document.createElement("header"), document.createElement("div"), document.createElement("div")];
  words.append(Object.assign(document.createElement("h2"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: text }));
  head.append(words, close);
  desk.className = styles.desk!;
  desk.tabIndex = 0;
  desk.append(content);
  dialog.append(head, desk);
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  return desk;
}

/** A page like this may not open the print window, so it shows the paper. */
export function printOnScreen() {
  window.print = () => {
    const paper = document.querySelector<HTMLElement>(`.${paperStyles.paper}`);
    if (!paper) return;
    const copy = document.createElement("div");
    copy.className = styles.sheet!;
    copy.style.width = paper.style.width;
    copy.append(...[...paper.childNodes].map((node) => node.cloneNode(true)));
    const codes = copy.style.width === "210mm" ? " The codes here are samples, so phones can't open them." : "";
    const desk = show("What gets printed", `This preview can't reach a printer. On your real site this opens the print window.${codes}`, copy, () => dispatchEvent(new Event("afterprint")));
    copy.style.zoom = String(Math.min(1, (desk.clientWidth - 40) / copy.offsetWidth));
  };
}

interface Downloads {
  save(file: { filename: string; data: Blob }): Promise<unknown>;
}
declare global {
  interface Window {
    claude?: { use(name: "downloads"): Promise<Downloads | null> };
  }
}

const blobOf = (address: string) => {
  const [head = "", data = ""] = address.split(/,(.*)/s);
  const bytes = head.endsWith(";base64") ? Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)) : decodeURIComponent(data);
  return new Blob([bytes], { type: head.slice(5).split(";")[0] });
};

/** Files the page made are handed to claude.ai, which asks before saving them. */
export function saveFiles() {
  const downloads = window.claude?.use("downloads").catch(() => null);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const { download: filename, href } = this;
    void (async () => {
      try {
        const files = await Promise.race([downloads, new Promise<null>((done) => setTimeout(done, 4_000, null))]);
        if (!files) throw new Error("No downloads here.");
        await files.save({ filename, data: blobOf(href) });
      } catch (error) {
        if ((error as { code?: string }).code === "declined") return;
        const picture = Object.assign(new Image(), { src: href, alt: filename });
        show(filename, "This preview can't save files here. On your real site this downloads.", picture);
      }
    })();
  };
}
