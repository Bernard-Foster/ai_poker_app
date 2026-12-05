const configuredBaseUrl = process.env.POKER_CONTENT_CDN_BASE_URL?.replace(
  /\/$/,
  "",
);

export function getMediaUrl(assetId: string): string | null {
  if (!configuredBaseUrl) return null;

  const normalizedAssetId = assetId.replace(/^\//, "");
  if (!normalizedAssetId || normalizedAssetId.includes("..")) {
    throw new Error("Invalid media asset id.");
  }

  return `${configuredBaseUrl}/${normalizedAssetId}`;
}
