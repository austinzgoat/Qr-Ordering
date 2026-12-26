import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { type Account, MIN_PASSWORD, type Permission, type Role, StaffError, USUAL_PERMISSIONS } from "../../shared/staff.ts";
import type { Activities } from "./activities.ts";
import type { Database } from "./database.ts";

const DAY = 24 * 3600_000;
/** A tablet that is used stays signed in. One left in a drawer does not. */
const SIGNED_IN_FOR = 30 * DAY;
const LINK_LASTS = 7 * DAY;

/** Slow on purpose, so a stolen file of passwords is of little use. */
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 };

const digest = (password: string, salt: Buffer) =>
  new Promise<Buffer>((done, fail) => scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? fail(error) : done(key))));

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}:${(await digest(password, salt)).toString("base64")}`;
}

async function matches(password: string, stored: string) {
  const [salt = "", key = ""] = stored.split(":").map((part) => Buffer.from(part, "base64"));
  return timingSafeEqual(await digest(password, salt as Buffer), key as Buffer);
}

/** Links and sign-ins are kept as fingerprints: whoever reads the database cannot use them. */
const fingerprint = (token: string) => createHash("sha256").update(token).digest("base64url");
const newSecret = () => randomBytes(24).toString("base64url");

interface StaffRow {
  id: string;
  restaurant: string;
  name: string;
  login: string;
  password: string | null;
  role: Role;
  permissions: string;
  active: number;
  link_ends: number | null;
  last_seen_at: number | null;
}

const toAccount = (row: StaffRow): Account => ({
  id: row.id, name: row.name, login: row.login, role: row.role, active: Boolean(row.active), invited: !row.password,
  permissions: row.role === "owner" ? USUAL_PERMISSIONS.owner : (JSON.parse(row.permissions) as Permission[]),
  lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null,
});

export interface SignedIn {
  account: Account;
  restaurant: string;
}

export interface Details {
  name: string;
  login: string;
  role: Role;
  permissions: Permission[];
}

/** Whether someone may change this person, or make someone this powerful. Nobody can hand out more than they have themselves. */
function mayManage(actor: Account, person: Pick<Account, "role" | "permissions">) {
  if (actor.role === "owner") return true;
  return person.role !== "owner" && person.permissions.every((permission) => actor.permissions.includes(permission));
}

export class Team {
  constructor(
    private readonly db: Database,
    private readonly activities: Activities,
    private readonly newId: () => string,
    private readonly now: () => number,
    private readonly secret: string,
  ) {}

  /** The link with which the first owner of a restaurant chooses a password. It works until there is an owner. */
  firstOwnerToken = (restaurant: string) => createHmac("sha256", this.secret).update(`first-owner/${restaurant}`).digest("base64url").slice(0, 32);

  hasOwner = (restaurant: string) => Boolean(this.db.get("SELECT 1 FROM staff WHERE restaurant = ? AND role = 'owner' AND password IS NOT NULL", restaurant));

  async signIn(login: string, password: string): Promise<{ token: string; restaurant: string }> {
    const row = this.db.get<StaffRow>("SELECT * FROM staff WHERE login = ?", login.trim().toLowerCase());
    // The same work for a name nobody has, so the time it takes gives nothing away.
    const right = await matches(password, row?.password ?? `${"A".repeat(22)}==:${"A".repeat(43)}=`);
    if (!right || !row?.password || !row.active) throw new StaffError("wrongPassword");
    this.activities.add(row.restaurant, row.name, "signedIn");
    return { token: this.newSignIn(row.id), restaurant: row.restaurant };
  }

  signOut(token: string) {
    this.db.run("DELETE FROM sign_ins WHERE token = ?", fingerprint(token));
  }

  who(token: string): SignedIn | undefined {
    const row = this.db.get<StaffRow & { ends: number }>(
      "SELECT staff.*, sign_ins.ends FROM sign_ins JOIN staff ON staff.id = sign_ins.staff_id WHERE sign_ins.token = ? AND active = 1", fingerprint(token),
    );
    const now = this.now();
    if (!row || row.ends < now) return undefined;
    if (row.ends < now + SIGNED_IN_FOR - DAY) this.db.run("UPDATE sign_ins SET ends = ? WHERE token = ?", now + SIGNED_IN_FOR, fingerprint(token));
    if (now - (row.last_seen_at ?? 0) > 60_000) this.db.run("UPDATE staff SET last_seen_at = ? WHERE id = ?", now, row.id);
    return { account: toAccount(row), restaurant: row.restaurant };
  }

  list(restaurant: string): Account[] {
    return this.db.all<StaffRow>("SELECT * FROM staff WHERE restaurant = ? ORDER BY active DESC, name COLLATE NOCASE", restaurant).map(toAccount);
  }

  /** With a password the account is ready at once. Without one, the link lets the person choose their own. */
  async add(restaurant: string, by: Account, details: Details, password?: string): Promise<{ account: Account; link?: string }> {
    if (!mayManage(by, details)) throw new StaffError("notAllowed");
    const hashed = password === undefined ? null : await hashPassword(this.goodPassword(password));
    return this.db.transaction(() => {
      const id = this.insert(restaurant, details, hashed);
      this.activities.add(restaurant, by.name, "staffInvited", { person: details.name, role: details.role });
      return { account: this.account(restaurant, id), ...(!hashed && { link: this.makeLink(id) }) };
    });
  }

  change(restaurant: string, by: Account, id: string, change: Partial<Details> & { active?: boolean }): Account {
    return this.db.transaction(() => {
      const before = this.account(restaurant, id);
      const after = { ...before, ...change };
      if (!mayManage(by, before) || !mayManage(by, after)) throw new StaffError("notAllowed");
      // Nobody can lock themselves out, so there is always an owner left who can sign in.
      if (id === by.id && (!after.active || after.role !== before.role)) throw new StaffError("notAllowed");
      this.unlessLoginIsUsed(after.login, id);
      this.db.run(
        "UPDATE staff SET name = ?, login = ?, role = ?, permissions = ?, active = ? WHERE id = ?",
        after.name, after.login, after.role, JSON.stringify(after.permissions), after.active ? 1 : 0, id,
      );
      if (!after.active) this.db.run("DELETE FROM sign_ins WHERE staff_id = ?", id);
      const what = after.active === before.active ? "staffChanged" : after.active ? "staffOn" : "staffOff";
      this.activities.add(restaurant, by.name, what, { person: after.name, role: after.role });
      return this.account(restaurant, id);
    });
  }

  /** A new link to choose a password with, for an invitation that ran out or a forgotten password. */
  newLink(restaurant: string, by: Account, id: string): string {
    const person = this.account(restaurant, id);
    if (!mayManage(by, person) || !person.active) throw new StaffError("notAllowed");
    this.activities.add(restaurant, by.name, "staffLink", { person: person.name });
    return this.makeLink(id);
  }

  remove(restaurant: string, by: Account, id: string) {
    const person = this.account(restaurant, id);
    if (id === by.id || !mayManage(by, person)) throw new StaffError("notAllowed");
    this.db.transaction(() => {
      this.db.run("DELETE FROM staff WHERE id = ?", id);
      this.activities.add(restaurant, by.name, "staffRemoved", { person: person.name });
    });
  }

  /** What a link is for, before the person has filled anything in. */
  welcome(token: string, restaurants: string[]): { restaurant: string; account?: Account } {
    const restaurant = restaurants.find((slug) => this.firstOwnerToken(slug) === token);
    if (restaurant && !this.hasOwner(restaurant)) return { restaurant };
    const row = this.db.get<StaffRow>("SELECT * FROM staff WHERE link = ? AND link_ends > ? AND active = 1", fingerprint(token), this.now());
    if (!row) throw new StaffError("linkUsed");
    return { restaurant: row.restaurant, account: toAccount(row) };
  }

  async accept(token: string, restaurants: string[], { name, login, password }: { name: string; login: string; password: string }) {
    this.welcome(token, restaurants);
    const hashed = await hashPassword(this.goodPassword(password));
    return this.db.transaction(() => {
      // Asked again: hashing takes a moment, and the link may have been used in the meantime.
      const { restaurant, account } = this.welcome(token, restaurants);
      let id = account?.id;
      if (id) {
        this.unlessLoginIsUsed(login, id);
        this.db.run("UPDATE staff SET name = ?, login = ?, password = ?, link = NULL, link_ends = NULL WHERE id = ?", name, login, hashed, id);
        this.db.run("DELETE FROM sign_ins WHERE staff_id = ?", id);
      } else {
        id = this.insert(restaurant, { name, login, role: "owner", permissions: USUAL_PERMISSIONS.owner }, hashed);
      }
      this.activities.add(restaurant, name, account && !account.invited ? "passwordChanged" : "joined");
      return { token: this.newSignIn(id), restaurant };
    });
  }

  async changePassword(restaurant: string, account: Account, current: string, next: string): Promise<string> {
    const row = this.db.get<StaffRow>("SELECT * FROM staff WHERE id = ?", account.id);
    if (!row?.password || !(await matches(current, row.password))) throw new StaffError("wrongPassword");
    const hashed = await hashPassword(this.goodPassword(next));
    return this.db.transaction(() => {
      this.db.run("UPDATE staff SET password = ? WHERE id = ?", hashed, account.id);
      // Every other device has to sign in again.
      this.db.run("DELETE FROM sign_ins WHERE staff_id = ?", account.id);
      this.activities.add(restaurant, account.name, "passwordChanged");
      return this.newSignIn(account.id);
    });
  }

  /** For someone with access to the server, when the only owner forgot the password. */
  linkForOwner(restaurant: string): string | undefined {
    const owner = this.db.get<StaffRow>("SELECT * FROM staff WHERE restaurant = ? AND role = 'owner' ORDER BY active DESC, last_seen_at DESC", restaurant);
    if (!owner) return this.firstOwnerToken(restaurant);
    this.db.run("UPDATE staff SET active = 1 WHERE id = ?", owner.id);
    return this.makeLink(owner.id);
  }

  tidy() {
    this.db.run("DELETE FROM sign_ins WHERE ends < ?", this.now());
  }

  private account(restaurant: string, id: string): Account {
    const row = this.db.get<StaffRow>("SELECT * FROM staff WHERE restaurant = ? AND id = ?", restaurant, id);
    if (!row) throw new StaffError("notFound");
    return toAccount(row);
  }

  private insert(restaurant: string, { name, login, role, permissions }: Details, password: string | null) {
    this.unlessLoginIsUsed(login);
    const id = this.newId();
    this.db.run(
      "INSERT INTO staff (id, restaurant, name, login, password, role, permissions) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id, restaurant, name, login, password, role, JSON.stringify(permissions),
    );
    return id;
  }

  private makeLink(id: string) {
    const link = newSecret();
    this.db.run("UPDATE staff SET link = ?, link_ends = ? WHERE id = ?", fingerprint(link), this.now() + LINK_LASTS, id);
    return link;
  }

  private newSignIn(id: string) {
    const token = newSecret();
    this.db.run("INSERT INTO sign_ins (token, staff_id, ends) VALUES (?, ?, ?)", fingerprint(token), id, this.now() + SIGNED_IN_FOR);
    return token;
  }

  private goodPassword(password: string) {
    if (password.length < MIN_PASSWORD) throw new StaffError("invalid");
    return password;
  }

  private unlessLoginIsUsed(login: string, except = "") {
    if (this.db.get("SELECT 1 FROM staff WHERE login = ? AND id <> ?", login, except)) throw new StaffError("taken");
  }
}
