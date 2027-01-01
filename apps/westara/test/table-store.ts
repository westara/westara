/**
 * A few tables in memory that answer the real Drizzle queries of the passkey
 * code. Every condition is compiled to its SQL text and checked against the
 * rows, so a condition that is missing in the code is missing here as well.
 * It knows only what those queries use and throws on anything else.
 */
import { getTableColumns, getTableName, type SQL } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";

type Row = Record<string, unknown>;
type Query = { text: string; params: unknown[] };

const dialect = new PgDialect();

function compile(condition: SQL): Query {
  const { sql: text, params } = dialect.sqlToQuery(condition);
  return { text: text.replace(/\s+/g, " ").trim(), params };
}

/** "(a and b) or c" into its parts, leaving what is in brackets alone. */
function split(text: string, word: " and " | " or "): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    if (text[i] === ")") depth -= 1;
    if (depth === 0 && text.startsWith(word, i)) {
      parts.push(text.slice(from, i));
      from = i + word.length;
    }
  }
  return [...parts, text.slice(from)].map((part) => part.trim());
}

const time = (value: unknown) =>
  value instanceof Date ? value.getTime() : Date.parse(String(value));

export function createTableStore(tables: PgTable[]) {
  const rows = new Map<string, Row[]>(
    tables.map((table) => [getTableName(table), []]),
  );
  const of = (table: PgTable) => {
    const found = rows.get(getTableName(table));
    if (!found) throw new Error(`no table ${getTableName(table)}`);
    return found;
  };
  /** Keyed `table.column`, as the SQL names them. */
  const named = (table: PgTable, row: Row): Row =>
    Object.fromEntries(
      Object.entries(getTableColumns(table)).map(([key, column]) => [
        `${getTableName(table)}.${column.name}`,
        row[key] ?? null,
      ]),
    );

  function holds(text: string, params: unknown[], row: Row): boolean {
    const any = split(text, " or ");
    if (any.length > 1) return any.some((part) => holds(part, params, row));
    const all = split(text, " and ");
    if (all.length > 1) return all.every((part) => holds(part, params, row));
    if (/^\(.*\)$/.test(text)) return holds(text.slice(1, -1), params, row);

    const inner = /^exists \( ?select 1 from "(\w+)" where (.*?) ?\)$/.exec(
      text,
    );
    if (inner) {
      const table = tables.find((one) => getTableName(one) === inner[1]);
      if (!table) throw new Error(`no table ${inner[1]}`);
      return of(table).some((other) =>
        holds(inner[2] ?? "", params, named(table, other)),
      );
    }
    const value = (table?: string, column?: string) => {
      const name = `${table}.${column}`;
      if (!(name in row)) throw new Error(`no column ${name}`);
      return row[name];
    };
    const starts = /^starts_with\("(\w+)"\."(\w+)", \$(\d+)\)$/.exec(text);
    if (starts) {
      return String(value(starts[1], starts[2])).startsWith(
        String(params[Number(starts[3]) - 1]),
      );
    }
    const empty = /^"(\w+)"\."(\w+)" is null$/.exec(text);
    if (empty) return value(empty[1], empty[2]) === null;
    const join = /^"(\w+)"\."(\w+)" = "(\w+)"\."(\w+)"$/.exec(text);
    if (join) return value(join[1], join[2]) === value(join[3], join[4]);
    const compare = /^"(\w+)"\."(\w+)" (=|<|>) \$(\d+)(?:::uuid)?$/.exec(text);
    if (!compare) throw new Error(`not understood: ${text}`);
    const left = value(compare[1], compare[2]);
    const right = params[Number(compare[4]) - 1];
    if (compare[3] === "=") return left === right;
    const [a, b] = [time(left), time(right)];
    if (Number.isNaN(a) || Number.isNaN(b)) throw new Error(`no time: ${text}`);
    return compare[3] === "<" ? a < b : a > b;
  }

  const matches = (condition: SQL | undefined, row: Row) => {
    if (!condition) return true;
    const { text, params } = compile(condition);
    return holds(text, params, row);
  };

  const pick = (columns: Row, row: Row) =>
    Object.fromEntries(
      Object.entries(columns).map(([key, column]) => {
        const { name, table } = column as { name: string; table: PgTable };
        return [key, row[`${getTableName(table)}.${name}`]];
      }),
    );

  /** Awaitable, and `.limit()` or `.orderBy()` go on from there. */
  const answer = (result: Row[]) =>
    Object.assign(Promise.resolve(result), {
      limit: async (n: number) => result.slice(0, n),
      // Rows keep the order in which they were added.
      orderBy: async () => result,
    });

  const db = {
    select: (columns: Row) => ({
      from: (table: PgTable) => {
        let found = of(table).map((row) => named(table, row));
        const where = (condition?: SQL) =>
          answer(
            found
              .filter((row) => matches(condition, row))
              .map((row) => pick(columns, row)),
          );
        return {
          where,
          innerJoin: (other: PgTable, on: SQL) => {
            found = found
              .flatMap((row) =>
                of(other).map((next) => ({ ...row, ...named(other, next) })),
              )
              .filter((row) => matches(on, row));
            return { where };
          },
        };
      },
    }),
    insert: (table: PgTable) => ({
      values: async (row: Row) => {
        of(table).push({ ...row });
      },
    }),
    update: (table: PgTable) => ({
      set: (change: Row) => ({
        where: (condition: SQL) => {
          const hit = of(table).filter((row) =>
            matches(condition, named(table, row)),
          );
          for (const row of hit) Object.assign(row, change);
          return Object.assign(Promise.resolve(hit), {
            returning: async (columns: Row) =>
              hit.map((row) => pick(columns, named(table, row))),
          });
        },
      }),
    }),
    delete: (table: PgTable) => ({
      where: (condition: SQL) => {
        const all = of(table);
        const gone = all.filter((row) => matches(condition, named(table, row)));
        rows.set(
          getTableName(table),
          all.filter((row) => !gone.includes(row)),
        );
        return Object.assign(Promise.resolve(gone), {
          returning: async (columns: Row) =>
            gone.map((row) => pick(columns, named(table, row))),
        });
      },
    }),
  };
  return { db, of };
}
