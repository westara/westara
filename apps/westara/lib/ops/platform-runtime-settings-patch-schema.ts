import { z } from "zod";

import { LIVE_CONNECT_PROVIDER_IDS } from "@/lib/captain/live-connect/live-connect-catalog-shared";

const nullableBool = z.boolean().nullable().optional();

const liveConnectKnobPatch = z
  .object({
    newConnects: nullableBool,
    sync: nullableBool,
  })
  .optional();

/**
 * One knob object per catalog id. A missing id is stripped on parse, so an
 * Ops Off for that provider never reaches the database.
 */
export const platformRuntimeConnectorsPatchSchema = z.object(
  Object.fromEntries(
    LIVE_CONNECT_PROVIDER_IDS.map((id) => [id, liveConnectKnobPatch]),
  ) as Record<
    (typeof LIVE_CONNECT_PROVIDER_IDS)[number],
    typeof liveConnectKnobPatch
  >,
);
