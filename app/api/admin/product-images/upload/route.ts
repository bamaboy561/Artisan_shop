import {allowed} from "@/features/admin/product-table/rights-store";
import {getDb} from "@/lib/db";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";

import { getOptionalSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { isLocalFileStorage, putStoredFile } from "@/lib/server/file-storage";

const maxLocalImageBytes = 25 * 1024 * 1024;

const allowedProductImageTypes = [
  "image/avif",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export async function POST(request: Request) {
  const session = await getOptionalSession();

  if (!session?.userId || !canAccessGeneralAdmin(session.roleCode)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!await allowed(getDb(),session.userId,"edit")) return NextResponse.json({error:"Нет права редактировать товары"},{status:403});
  // Свой сервер: фото приходит формой и сохраняется в папку хранилища.
  if (isLocalFileStorage()) {
    return saveToLocalStorage(request);
  }

  let body: HandleUploadBody;

  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid upload request" },
      { status: 400 },
    );
  }

  try {
    const response = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("products/")) {
          throw new Error("Invalid upload path");
        }

        return {
          allowedContentTypes: [...allowedProductImageTypes],
          addRandomSuffix: true,
        };
      },
    });

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";

    return NextResponse.json({ error: message }, { status: 400 });
  }
}

async function saveToLocalStorage(request: Request) {
  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload request" }, { status: 400 });
  }

  const file = form.get("file");
  const pathname = String(form.get("pathname") ?? "");

  if (!(file instanceof File) || !pathname.startsWith("products/")) {
    return NextResponse.json({ error: "Invalid upload request" }, { status: 400 });
  }

  if (
    !(allowedProductImageTypes as readonly string[]).includes(file.type) ||
    file.size > maxLocalImageBytes
  ) {
    return NextResponse.json(
      { error: "Фото должно быть PNG, JPG, WEBP или AVIF до 25 МБ." },
      { status: 400 },
    );
  }

  try {
    const stored = await putStoredFile(pathname, file, {
      addRandomSuffix: true,
      contentType: file.type,
    });

    return NextResponse.json({ url: stored.url });
  } catch {
    return NextResponse.json({ error: "Не удалось сохранить фото." }, { status: 500 });
  }
}
