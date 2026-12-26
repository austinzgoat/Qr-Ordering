import { type ReactNode, useCallback, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import styles from "./print.module.css";

const MM = 96 / 25.4;

interface Job {
  content: ReactNode;
  /** Width of the paper in millimetres, and its height for sheets. A roll is cut where the text ends. */
  width: number;
  height?: number;
}

/** Prints only what it is given, not the page around it. */
export function usePrinter() {
  const [job, setJob] = useState<Job>();

  const print = useCallback(async (next: Job) => {
    flushSync(() => setJob(next));
    const paper = document.querySelector<HTMLElement>(`.${styles.paper}`)!;
    await document.fonts.ready;
    await Promise.all([...paper.querySelectorAll("img")].map((image) => image.decode().catch(() => undefined)));
    const page = document.createElement("style");
    const height = next.height ?? Math.ceil(paper.scrollHeight / MM) + 2;
    page.textContent = `@page { size: ${next.width}mm ${height}mm; margin: 0; }`;
    document.head.append(page);
    // On an iPad print() returns at once, so the paper stays until the print window has really closed.
    window.addEventListener("afterprint", () => {
      page.remove();
      setJob(undefined);
    }, { once: true });
    window.print();
  }, []);

  const paper = job && createPortal(<div className={styles.paper} aria-hidden="true" style={{ width: `${job.width}mm` }}>{job.content}</div>, document.body);
  return { print, paper };
}
