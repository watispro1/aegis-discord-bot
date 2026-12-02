"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.securityTxt = securityTxt;
const layout_1 = require("./layout");
/** RFC 9116 security.txt. Expires is computed per request, 180 days ahead. */
function securityTxt(origin, now = Date.now()) {
    const expires = new Date(now + 180 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    return [
        `Contact: ${layout_1.REPO_URL}/security/advisories/new`,
        `Expires: ${expires}`,
        "Preferred-Languages: en",
        `Policy: ${layout_1.REPO_URL}/blob/main/SECURITY.md`,
        ...(origin ? [`Canonical: ${origin}/.well-known/security.txt`] : []),
        "",
    ].join("\n");
}
