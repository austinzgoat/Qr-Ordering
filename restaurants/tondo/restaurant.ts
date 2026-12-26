import type { Restaurant } from "../../shared/types.ts";
import { menu } from "./menu.ts";

export const tondo: Restaurant = {
  slug: "tondo",
  name: "Tondo",
  logo: "/tondo/logo.svg",
  currency: "VND",
  timeZone: "Asia/Ho_Chi_Minh",
  languages: ["en", "vi", "ko"],
  defaultLanguage: "en",
  theme: {},
  tableIdleMinutes: 180,
  contact: { address: "", phone: "", email: "" },
  charges: { service: 0, tax: 0, taxIncluded: true },
  hours: null,
  closure: null,
  menu,
};
