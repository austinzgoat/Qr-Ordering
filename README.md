# QR table ordering

Guests scan the code on their table, choose dine in or take away, and order from a shared basket. They pay at the counter,
and can leave a rating of 1 to 5 stars with a name and a few words. English, Vietnamese and Korean. One system for many restaurants; the first one, "Tondo", is a sample.

**Built:** the customer pages, a small server that keeps every phone at a table in step, and the QR cards.
**Not built yet:** screens for the kitchen and staff, an admin page for menus, and a database.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:5173/t/tondo/29cs6VtRKqPMBkBD> (table 1). To try it on phones on the same wifi, run `npm run qr -- tondo`
and scan the codes in `qr-cards/tondo/cards.html`.

| Command | Does |
| --- | --- |
| `npm test` | Checks prices, dietary signs, baskets and orders |
| `npm run test:e2e` | Opens real browsers, including two phones at one table |
| `npm run build` then `npm start` | Runs the finished version on one port (`PORT`, default 8787) |
| `npm run build:preview` | Builds `dist-preview/`: the customer page on one screen, no server needed |

## QR codes

Each table has its own code, made from its token in `restaurants/<name>/tables.json` and a secret, `TABLE_SECRET`, that only the server
knows. Anyone may read the tokens: without the secret they do not open a table on the real site. Never put the secret in the project.

```bash
TABLE_SECRET=<the server's secret> npm run qr -- tondo --url https://order.example.com
```

This writes one SVG per table and a page of cards to print. Use the address the site will really have: printed codes cannot be changed later.
For only some tables, name them: `npm run qr -- tondo 4 7 --url …`. Add tables with `--add "13" "Terrace 1"`. If a code leaks, `--replace "4"` gives table 4 a new one and stops the old one.

To try the codes before the site is online, `npm run qr -- tondo 1 2 3 --preview <link to the preview>` makes codes that open the preview
at that table. They are for testing only: the preview keeps each phone's basket to itself and sends no orders anywhere.

## Add a restaurant

1. Copy `restaurants/tondo` and change `restaurant.ts` (the exported name, slug, name, logo, currency, time zone, languages, colours).
2. Edit `menu.ts`. Prices are whole numbers in the currency's smallest unit: `159_000` is 159,000₫, and `1095` would be £10.95.
   Categories show as one row of tabs after "All", in the order listed.
3. Empty `tables.json` to `[]`, add the restaurant to `restaurants/index.ts`, then create tables with `npm run qr -- <name> --add …`.

The design is black on white, so the food is the only colour. To give a restaurant its own colour, set `theme: { "--accent": "#…" }`
in `restaurant.ts`; `src/styles/tokens.css` lists everything that can be changed.

Allergens and dietary signs come from `menu.ts`. The sample data is typical for each dish, not checked against a real recipe:
**every restaurant must confirm its own before guests rely on it.**

## Where things are

| Folder | Holds |
| --- | --- |
| `src/` | The pages guests see. `src/i18n` has all wording in the three languages |
| `shared/` | The rules: prices, signs, baskets, orders. Used by the server, the pages and the preview |
| `server/` | The web server. `store.ts` is the only part that knows how tables are saved |
| `restaurants/` | One folder per restaurant |
| `scripts/food/` | Makes the food pictures (see below) |

Tables are saved in `data/tables.json`, every placed order is added to `data/orders.jsonl`, and every
review to `data/reviews.jsonl`. Reviews can hold names, so treat that file as personal data.

## Put it online

The `Dockerfile` builds the pages and runs the server. Any host that keeps one container running and gives it a lasting disk will do.

| Setting | Value |
| --- | --- |
| Disk (volume) | Mounted at `/data`. Without it, every update of the site empties all baskets and loses orders and reviews |
| Copies | Exactly one. Two would each keep their own baskets |
| Health check | `/api/health` |
| `TABLE_SECRET` | At least 32 random characters, kept secret. The server does not start without it. Changing it changes every table's code, so printed cards stop working |
| `PORT` | Set by most hosts by themselves |
| `CLIENT_ADDRESS_HEADER` | The header in which the host passes on a visitor's address, `X-Real-IP` on Railway. Without it all visitors share one limit |
| `REQUESTS_PER_MINUTE` | Per address, 900 unless set. A whole restaurant on one wifi counts as one address |

Then make the final codes with `TABLE_SECRET=… npm run qr -- tondo --url https://<the address>`. Decide on the address first: printed codes cannot be changed.

## Before real guests use it

- **Kitchen and staff screens.** Orders and reviews are saved, but nobody is shown them yet.
- **Changing dine in or take away.** Guests choose once. Until there is a staff screen, a wrong tap can only be put right by telling the staff.
- **Closing a table.** A table starts fresh after 3 hours without activity (`tableIdleMinutes`). Until staff can close a table,
  new guests who sit down sooner see the earlier orders.
- **Orders from outside.** Anyone with a photo of a code can order from anywhere. Let staff open a table, or confirm its first order.
- **A database** in place of `FileStore`, needed as soon as more than one server runs. It has to provide `SessionStore` in `shared/tables.ts`.
- **A native speaker** should read the Vietnamese and Korean.

## Food pictures

The pictures are 3D renders made by the scripts in `scripts/food`, so no photo licence is needed. They need Python with `bpy`, `numba`,
`numpy` and `pillow`:

```bash
cd scripts/food
python build.py renders --size 880 --samples 48 pizza/margherita layer/olives
python export.py renders ../../public/tondo
```

A restaurant can also use its own photos: cut-out WebP files, 360, 600 and 880 pixels square, with the names used in `menu.ts`.
Fonts are open source (SIL OFL).
