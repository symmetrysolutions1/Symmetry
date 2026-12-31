export const landStorageKey = "symmetry.explore.land.v2";
export const previewStorageKey = "symmetry.explore.land.walkthrough.v1";

export function walkthroughStorage(search: string, hostname: string) {
  const params = new URLSearchParams(search);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  const practice = local && params.get("recorrido") === "practica";
  const preview = practice || local && ["nuevo", "demo"].includes(params.get("recorrido") ?? "");
  const reset = preview && params.get("recorrido") === "nuevo";
  if (reset) params.set("recorrido", "demo");
  return { key: practice ? previewStorageKey + ".practice" : preview ? previewStorageKey : landStorageKey, preview, reset, search: params.toString() };
}
