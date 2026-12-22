import { NextResponse } from "next/server";
import { publicApiErrorMessage } from "@/lib/api-error";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { exportCaptainData } from "@/lib/captain/core/data-export";
import { buildCaptainDataExportZip } from "@/lib/captain/core/data-export-archive";
import { captainDataExportFilename } from "@/lib/captain/core/data-export-filename-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

/** Datenexport (DSGVO). Three downloads an hour. */
export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  try {
    await consumeUserRateLimit(userId, "data_export");
    const data = await exportCaptainData(userId);
    const filename = captainDataExportFilename();
    const zip = buildCaptainDataExportZip(data, {
      appSha: process.env.VERCEL_GIT_COMMIT_SHA,
    });

    return new NextResponse(Buffer.from(zip), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const status =
      err instanceof Error && err.message.includes("Rate limit") ? 429 : 500;
    return NextResponse.json(
      { error: publicApiErrorMessage(err, "Export failed.") },
      { status },
    );
  }
}
