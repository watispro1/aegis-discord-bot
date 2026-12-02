import { SUPPORT_SERVER_INVITE } from "./layout";

/** RFC 9116 security.txt. Expires is computed per request, 180 days ahead. */
export function securityTxt(origin: string, now: number = Date.now()): string {
  const expires = new Date(now + 180 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return [
    `Contact: ${SUPPORT_SERVER_INVITE}`,
    `Expires: ${expires}`,
    "Preferred-Languages: en",
    ...(origin ? [`Policy: ${origin}/security`] : []),
    ...(origin ? [`Canonical: ${origin}/.well-known/security.txt`] : []),
    "",
  ].join("\n");
}
