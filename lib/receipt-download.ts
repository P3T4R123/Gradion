export function receiptDownloadUrl(url: string) {
  try {
    const source = new URL(url);
    const backend = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    const prefix = "/storage/v1/object/public/receipts/";
    if (source.origin === backend.origin && source.pathname.startsWith(prefix)) {
      const path = decodeURIComponent(source.pathname.slice(prefix.length));
      return `/api/attachments?path=${encodeURIComponent(path)}`;
    }
    return ["http:", "https:"].includes(source.protocol) ? url : "";
  } catch {
    return "";
  }
}
