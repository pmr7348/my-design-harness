import content from "../../design/03-rules/content.json";

type Tree = { [k: string]: string | Tree };

export function t(key: string): string {
  const v = key.split(".").reduce<string | Tree | undefined>((n, k) => (typeof n === "object" ? n[k] : undefined), content as unknown as Tree);
  if (typeof v !== "string") {
    console.error(`[content] 없는 키: ${key}`);
    return key;
  }
  return v;
}
