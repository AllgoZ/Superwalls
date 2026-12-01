import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { ADMIN_ACCESS_COOKIE } from "@/lib/admin/cookies";
import type { Permission } from "@/lib/admin/permissions";
import { ApiError } from "@/lib/server/errors";
import { enforceRateLimit, handle, json } from "@/lib/server/http";
import { assertSameOrigin } from "@/lib/server/admin/op";
import { writeAudit } from "@/lib/server/admin/audit";
import { MAX_UPLOAD_BYTES, UPLOAD_FOLDERS, sniffImage, storeImage, type UploadFolder } from "@/lib/server/admin/media";
import { requireAdminApi } from "@/lib/server/admin/session";

const FOLDER_PERMISSION: Record<UploadFolder, Permission> = {
  products: "catalog.write",
  categories: "catalog.write",
  banners: "content.write",
  branding: "settings.manage",
};

/**
 * Image upload. The file is validated here (permission, size, real image bytes) and then handed to `storeImage`,
 * which writes it to Cloudflare R2 (when configured) or to Supabase Storage. The returned public URL is what the
 * admin forms save into Supabase. With R2 this route's permission check is the only write gate, so keep it first.
 */
export async function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES + 64_000) throw new ApiError("VALIDATION", "That file is too large (5 MB maximum).");

    const form = await request.formData();
    const folder = String(form.get("folder") ?? "") as UploadFolder;
    if (!UPLOAD_FOLDERS.includes(folder)) throw new ApiError("VALIDATION", "Unknown upload destination.");
    const admin = await requireAdminApi(FOLDER_PERMISSION[folder]);
    await enforceRateLimit("admin-upload", admin.userId, 60, 60);

    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError("VALIDATION", "Choose an image to upload.");
    if (file.size === 0) throw new ApiError("VALIDATION", "That file is empty.");
    if (file.size > MAX_UPLOAD_BYTES) throw new ApiError("VALIDATION", "That file is too large (5 MB maximum).");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type) throw new ApiError("VALIDATION", "Only JPEG, PNG or WebP images can be uploaded.");

    const year = new Date().getUTCFullYear();
    const path = `${folder}/${year}/${randomUUID()}.${type.ext}`;
    const adminToken = (await cookies()).get(ADMIN_ACCESS_COOKIE)?.value ?? null;
    const url = await storeImage({ path, type, bytes, adminToken });

    await writeAudit(admin, { action: "media.upload", entityType: "media", entityId: path, summary: `Uploaded ${folder} image`, metadata: { bytes: file.size, type: type.mime } });
    return json({ data: { url, path } });
  });
}
