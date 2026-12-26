/** Stands in for node:sqlite with a database that lives in the page. */
import initSqlJs, { type Statement as Prepared, type SqlValue } from "sql.js";

const { Database } = await initSqlJs();

export type SQLInputValue = SqlValue;

export class StatementSync {
  constructor(private readonly statement: Prepared, private readonly changes: () => number) {}

  all(...values: SqlValue[]) {
    const rows = [];
    this.statement.bind(values);
    while (this.statement.step()) rows.push(this.statement.getAsObject());
    this.statement.reset();
    return rows;
  }

  get(...values: SqlValue[]) {
    return this.all(...values)[0];
  }

  run(...values: SqlValue[]) {
    this.statement.run(values);
    return { changes: this.changes() };
  }
}

export class DatabaseSync {
  private readonly db = new Database();

  exec(sql: string) {
    this.db.exec(sql);
  }

  prepare(sql: string) {
    return new StatementSync(this.db.prepare(sql), () => this.db.getRowsModified());
  }

  close() {
    this.db.close();
  }
}
