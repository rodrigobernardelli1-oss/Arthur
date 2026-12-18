import { createECDH, randomBytes } from "node:crypto";
const key=createECDH("prime256v1");key.generateKeys();
const raw=key.getPrivateKey(),privateKey=Buffer.concat([Buffer.alloc(32-raw.length),raw]);
console.log("VAPID_PUBLIC_KEY="+key.getPublicKey().toString("base64url"));
console.log("VAPID_PRIVATE_KEY="+privateKey.toString("base64url"));
console.log("CRON_SECRET="+randomBytes(32).toString("hex"));
