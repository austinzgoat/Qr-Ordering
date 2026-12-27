# QR table ordering

Guests scan the code on their table, choose dine in or take away, and order from a shared basket. They pay at the counter,
and can leave a rating of 1 to 5 stars with a name and a few words. English, Vietnamese and Korean. One system for many restaurants; the first one, "Tondo", is a sample.

Staff see every order the moment it is placed. They accept it or reject it (all of it or one dish, with a reason the guest reads on the phone),
print a ticket for the kitchen, and move it on until it is brought out. The owner also gets an overview, sales, the menu, tables with their
QR codes, staff accounts and the restaurant's settings.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Guests: <http://localhost:5173/t/tondo/29cs6VtRKqPMBkBD> (table 1). To try it on phones on the same wifi, run `npm run qr -- tondo`
and scan the codes in `qr-cards/tondo-trial/cards.html`.

Staff: <http://localhost:5173/staff>. The first time, the server prints a link with which the owner chooses a password.

| Command | Does |
| --- | --- |
| `npm test` | Checks prices, dietary signs, baskets, orders, sales and who may do what |
| `npm run test:e2e` | Opens real browsers: phones at a table and the staff screen side by side |
| `npm run build` then `npm start` | Runs the finished version on one port (`PORT`, default 8787) |
| `npm run build:preview` | Builds two previews that need no server: `dist-preview/`, the customer page on one screen, and `dist-preview-staff/`, the customer page and the staff screens connected to each other, with made-up orders |

## The staff screens

| Page | For |
| --- | --- |
| Overview | Today's sales, orders, average and pending orders, compared with the same time yesterday. What sells and what does not |
| Orders | New, accepted and ready orders on one board, with a sound for new ones. All earlier orders, by number, table, status or day |
| Tables | The restaurant drawn from above, with every table where it stands. Who is where, what is to pay, "Paid, clear table". Add, rename, switch off and delete tables. QR codes as PNG, SVG or cards to print |
| Menu | Dishes and their order, prices, photos, labels such as Bestseller, descriptions in each language, sold out, categories, customization options, allergens |
| Sales | By day, week and month, by dish and by category, always compared with the time before |
| Staff | Accounts, roles and permissions, invitation links, and a list of who did what |
| Settings | Name, logo, address, opening hours, closing for now, languages, currency, service charge and tax, alerts, tickets |

- **Money** counts from the moment an order is accepted. Rejected orders and dishes never count.
- **Tickets** are printed through the browser's print window, on 80 or 58 mm paper or any other printer. To skip that window, start Chrome
  with `--kiosk-printing` on the computer at the counter.
- **Invitations** are links that work once, for 7 days. The system sends no email: the owner passes the link on.
- **Leave the Orders page open** on the tablet. It keeps the screen awake and sounds again until someone answers.

## QR codes

The codes to print come from the staff screen, under Tables. They use the address the staff screen was opened with, so open it at the
address the site will keep: printed codes cannot be changed later.

The first codes of a restaurant are made from the tokens in `restaurants/<name>/tables.json` and a secret, `TABLE_SECRET`, that only the
server knows. Anyone may read the tokens: without the secret they open nothing on the real site. Never put the secret in the project.

To try codes before the site is online, `npm run qr -- tondo 1 2 3 --preview <link to the preview>` makes codes that open the preview
at that table. They are for testing only: the preview keeps each phone's basket to itself and sends no orders anywhere.

## Add a restaurant

1. Copy `restaurants/tondo` and change `restaurant.ts` (the exported name, slug, name, logo, currency, time zone, languages, colours).
2. Edit `menu.ts`. Prices are whole numbers in the currency's smallest unit: `159_000` is 159,000₫, and `1095` would be £10.95.
   Categories show as one row of tabs after "All", in the order listed.
3. Empty `tables.json` to `[]` and add the restaurant to `restaurants/index.ts`. The rest is done on the staff screen.

These files are only the start. The first time the server sees a restaurant it copies them into the database, and from then on the
staff screens are the only place where the menu, tables and settings change.

The design is black on white, so the food is the only colour. To give a restaurant its own colour, set `theme: { "--accent": "#…" }`
in `restaurant.ts`; `src/styles/tokens.css` lists everything that can be changed.

Allergens and dietary signs come from `menu.ts`. The sample data is typical for each dish, not checked against a real recipe:
**every restaurant must confirm its own before guests rely on it.**

## Where things are

| Folder | Holds |
| --- | --- |
| `src/` | The pages guests see. `src/i18n` has all wording in the three languages |
| `src/staff/` | The staff screens, with their wording in `text/` |
| `shared/` | The rules: prices, signs, baskets, orders. Used by the server, the pages and the preview |
| `server/` | The web server. `server/data` is the only part that knows the database |
| `restaurants/` | One folder per restaurant |
| `scripts/food/` | Makes the food pictures (see below) |

Everything is saved in `DATA_DIR` (default `data/`): the database `restaurants.db`, uploaded pictures in `uploads/`, and a copy of the
database for each of the last seven days in `backups/`. It holds names, reviews and staff accounts, so treat it as personal data. The copies
are on the same disk: download one now and then. Passwords are stored in a form that cannot be read back.

## Put it online

The `Dockerfile` builds the pages and runs the server. Any host that keeps one container running and gives it a lasting disk will do.

| Setting | Value |
| --- | --- |
| Disk (volume) | Mounted at `/data`. Without it, every update of the site loses everything |
| Copies | Exactly one. Two would not hear of each other's orders |
| Health check | `/api/health` |
| `TABLE_SECRET` | At least 32 random characters, kept secret. The server does not start without it. Changing it changes every table's code, so printed cards stop working |
| `PORT` | Set by most hosts by themselves |
| `CLIENT_ADDRESS_HEADER` | The header in which the host passes on a visitor's address, `X-Real-IP` on Railway. Without it all visitors share one limit |
| `REQUESTS_PER_MINUTE` | Per address, 900 unless set. A whole restaurant on one wifi counts as one address |

Then open the owner's first link and choose a password. It is made from the secret and is not in the logs:

```bash
node -e 'console.log("/staff/welcome/" + require("crypto").createHmac("sha256", process.env.TABLE_SECRET).update("first-owner/tondo").digest("base64url").slice(0, 32))'
```

It stops working once there is an owner. If the only owner forgets the password, run `server/owner-link.ts` where the site runs.

## Before real guests use it

- **Confirm the menu.** Prices, allergens and dietary signs of the sample are not from a real kitchen.
- **Try the printer** that will be used, and the sound of the tablet, at the counter itself.
- **Orders from outside.** Anyone with a photo of a code can order from anywhere. Staff see each order before the kitchen does, can reject it,
  and can give a table a new code.
- **Start fresh.** Settings has a button that deletes all trial orders and reviews before the first real day.
- **A native speaker** should read the Vietnamese and Korean, on the phones and on the staff screens.
- **More than one server** needs another database than SQLite, and another way to tell screens about changes than `server/data/hub.ts`.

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
