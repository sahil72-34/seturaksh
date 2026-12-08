import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { DB_PATH, getDb } from "@/lib/db";
import {
  buildFullBackupPayload,
  getAutoBackupConfig,
  getDetectedCloudBackupDir,
  listBackupSnapshots,
  restoreFullBackupPayload,
  runAutoBackupSnapshot,
  updateAutoBackupConfig,
} from "@/lib/auto-backup";
import type { FullBackupPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const action = req.nextUrl.searchParams.get("action");

    if (action === "status") {
      // Run periodic backup if overdue, then return status + snapshots
      runAutoBackupSnapshot(db, false);
      const config = getAutoBackupConfig(db);
      const snapshots = listBackupSnapshots(config.backup_dir);
      return NextResponse.json({
        config,
        snapshots,
        cloudDirSuggestion: getDetectedCloudBackupDir(),
        dbPath: DB_PATH,
      });
    }

    if (action === "download") {
      const requested = path.basename(
        req.nextUrl.searchParams.get("file") || ""
      );
      if (!requested) {
        return NextResponse.json({ error: "Missing filename" }, { status: 400 });
      }
      const config = getAutoBackupConfig(db);
      const fullPath = path.join(config.backup_dir, requested);
      if (!fs.existsSync(fullPath)) {
        return NextResponse.json(
          { error: "Backup file not found" },
          { status: 404 }
        );
      }
      const data = fs.readFileSync(fullPath);
      const contentType = requested.endsWith(".db")
        ? "application/vnd.sqlite3"
        : "application/json; charset=utf-8";
      return new NextResponse(data, {
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `attachment; filename="${requested}"`,
        },
      });
    }

    const payload = buildFullBackupPayload(db);
    const fileName = `gst-billing-full-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;

    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    console.error("Backup export error:", err);
    return NextResponse.json(
      { error: "Failed to generate backup" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    if (body?.action === "run_now") {
      const result = runAutoBackupSnapshot(db, true);
      const snapshots = listBackupSnapshots(result.config.backup_dir);
      if (result.error) {
        return NextResponse.json(
          { error: result.error, config: result.config, snapshots },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        snapshotFile: result.snapshotFile,
        config: result.config,
        snapshots,
      });
    }

    if (body?.action === "update_config") {
      const config = updateAutoBackupConfig(db, {
        enabled: body.enabled,
        interval_hours: body.interval_hours,
        backup_dir: body.backup_dir,
      });
      const snapshots = listBackupSnapshots(config.backup_dir);
      return NextResponse.json({ success: true, config, snapshots });
    }

    if (body?.action === "restore_snapshot") {
      const filename = path.basename(String(body.filename || ""));
      if (!filename || !filename.endsWith(".json")) {
        return NextResponse.json(
          { error: "Please select a .json snapshot to restore" },
          { status: 400 }
        );
      }
      const config = getAutoBackupConfig(db);
      const fullPath = path.join(config.backup_dir, filename);
      if (!fs.existsSync(fullPath)) {
        return NextResponse.json(
          { error: "Snapshot file not found" },
          { status: 404 }
        );
      }
      const parsed = JSON.parse(
        fs.readFileSync(fullPath, "utf-8")
      ) as FullBackupPayload;
      if (
        !parsed?.data ||
        !Array.isArray(parsed.data.clients) ||
        !Array.isArray(parsed.data.documents) ||
        !Array.isArray(parsed.data.document_items)
      ) {
        return NextResponse.json(
          { error: "Invalid snapshot JSON structure" },
          { status: 400 }
        );
      }
      const counts = restoreFullBackupPayload(db, parsed);
      return NextResponse.json({ success: true, counts });
    }

    const payload = body as FullBackupPayload;
    if (
      !payload ||
      !payload.data ||
      !Array.isArray(payload.data.clients) ||
      !Array.isArray(payload.data.documents) ||
      !Array.isArray(payload.data.document_items)
    ) {
      return NextResponse.json(
        { error: "Invalid backup file format" },
        { status: 400 }
      );
    }

    const counts = restoreFullBackupPayload(db, payload);
    return NextResponse.json({ success: true, counts });
  } catch (err) {
    console.error("Backup POST error:", err);
    return NextResponse.json(
      { error: "Backup operation failed" },
      { status: 500 }
    );
  }
}
