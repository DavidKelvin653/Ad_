#!/usr/bin/env node
// npm run keys -- create --name torchgrowth --scopes read,render | list | revoke --id key_...
import { parseArgs } from "node:util";
import { createKey, listKeys, revokeKey } from "../server/auth.mjs";
const { values: v, positionals: [cmd] } = parseArgs({ allowPositionals: true, options: { name: { type: "string" }, scopes: { type: "string" }, id: { type: "string" } } });
try {
  if (cmd === "create") { const k = createKey({ name: v.name, scopes: v.scopes?.split(",") }); console.log(`${k.id}  ${k.name}  [${k.scopes}]\n${k.secret}\nStore it now: only a hash is kept.`); }
  else if (cmd === "list") console.table(listKeys());
  else if (cmd === "revoke") console.log(revokeKey(v.id) ? "revoked" : "no such key");
  else { console.error("usage: npm run keys -- create --name X --scopes read,render | list | revoke --id key_…"); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }
