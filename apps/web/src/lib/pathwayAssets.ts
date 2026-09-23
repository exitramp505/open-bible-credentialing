import { requireSupabase } from "./supabase";

const PATHWAY_ASSET_BUCKET = "pathway-assets";
const MAX_PATHWAY_ASSET_BYTES = 100 * 1024 * 1024;

function safeFilename(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(-140) || "asset";
}

export type UploadedPathwayAsset = {
  publicUrl: string;
  storagePath: string;
  filename: string;
  mimeType: string;
  byteSize: number;
};

export async function uploadPathwayAsset(input: {
  versionId: string;
  stepId: string;
  file: File;
}) {
  if (!input.file.size) throw new Error("Choose a file to upload.");
  if (input.file.size > MAX_PATHWAY_ASSET_BYTES) {
    throw new Error("Pathway assets must be 100 MB or smaller.");
  }

  const client = requireSupabase();
  const storagePath = [
    "versions",
    input.versionId,
    input.stepId,
    \`\${crypto.randomUUID()}-\${safeFilename(input.file.name)}\`
  ].join("/");

  const { error } = await client.storage
    .from(PATHWAY_ASSET_BUCKET)
    .upload(storagePath, input.file, {
      cacheControl: "3600",
      contentType: input.file.type || undefined,
      upsert: false
    });

  if (error) throw error;

  const { data } = client.storage.from(PATHWAY_ASSET_BUCKET).getPublicUrl(storagePath);

  return {
    publicUrl: data.publicUrl,
    storagePath,
    filename: input.file.name,
    mimeType: input.file.type || "application/octet-stream",
    byteSize: input.file.size
  } satisfies UploadedPathwayAsset;
}
