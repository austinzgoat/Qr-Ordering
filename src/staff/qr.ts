import QRCode from "qrcode";
import type { Restaurant } from "../../shared/types.ts";

/** What a phone opens when it scans the code. */
export const linkFor = ({ slug }: Restaurant, token: string) => `${location.origin}/t/${slug}/${token}`;

const LOOK = { errorCorrectionLevel: "M", margin: 4 } as const;
export const codeAsSvg = (link: string) => QRCode.toString(link, { type: "svg", ...LOOK });
/** For showing on the page and on the cards. An SVG inside a data address stays sharp at any size. */
export const codeAsImage = async (link: string) => `data:image/svg+xml,${encodeURIComponent(await codeAsSvg(link))}`;

function save(name: string, address: string) {
  const link = document.createElement("a");
  link.download = name;
  link.href = address;
  link.click();
}

const fileName = (label: string) => `table-${label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`;
export const downloadPng = async (label: string, link: string) => save(`${fileName(label)}.png`, await QRCode.toDataURL(link, { ...LOOK, width: 1200 }));
export const downloadSvg = async (label: string, link: string) => save(`${fileName(label)}.svg`, await codeAsImage(link));
