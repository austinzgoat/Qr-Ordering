/**
 * Prints a link with which the owner of a restaurant can choose a new password. For when the only owner forgot it.
 * Run it where the site runs: `node --import tsx server/owner-link.ts tondo https://order.example.com`
 */
import { Platform } from "./data/platform.ts";

const [slug = "", address = "http://localhost:5173"] = process.argv.slice(2);
const platform = new Platform({ folder: process.env.DATA_DIR ?? "data", restaurants: [], secret: process.env.TABLE_SECRET ?? "only for trying it out on this computer" });
if (platform.restaurants.has(slug)) console.log(`${address}/staff/welcome/${platform.team.linkForOwner(slug)}`);
else console.error(`Name a restaurant: ${platform.restaurants.slugs().join(", ")}`);
platform.db.close();
