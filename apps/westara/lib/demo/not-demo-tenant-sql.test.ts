import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  notDemoHouseholdSql,
  notDemoUserSql,
} from "@/lib/demo/not-demo-tenant-sql";
import { DEMO_TENANT_EMAIL_PATTERN } from "@/lib/ops/fixture-tenant-shared";

const dialect = new PgDialect();

describe("notDemo tenant SQL", () => {
  it("excludes a demo email and an is_demo household for a user", () => {
    const query = dialect.sqlToQuery(notDemoUserSql(sql.raw("users.id")));
    expect(query.sql).toContain("is_demo");
    expect(query.sql).toContain("demo_user");
    expect(query.params).toContain(DEMO_TENANT_EMAIL_PATTERN);
  });

  it("excludes an is_demo household and a demo owner email", () => {
    const query = dialect.sqlToQuery(
      notDemoHouseholdSql(sql.raw("households.id")),
    );
    expect(query.sql).toContain("is_demo");
    expect(query.sql).toContain("demo_household");
    expect(query.params).toContain(DEMO_TENANT_EMAIL_PATTERN);
  });
});
