// Usage: npm run hash-password -w @seo/web -- "mat-khau"
// Same format as src/lib/password.ts: saltHex:hashHex
import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];
if (!password) {
  console.error('Thiếu mật khẩu. Dùng: npm run hash-password -w @seo/web -- "mat-khau"');
  process.exit(1);
}
const salt = randomBytes(16);
console.log(`${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`);
