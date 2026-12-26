/** Printing and downloading, in a page that may do neither: it shows the paper or the picture instead. */
import paperStyles from "../../src/staff/print.module.css";
import styles from "./staff.module.css";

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
