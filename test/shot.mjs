// node test/shot.mjs <port> <out.png> [setup.js] : runs setup.js (optional) in the 1204 x 642 window, then saves a 2x screenshot.
// The window is made barely visible (opacity 0.01) only for the capture, and hidden again after.
import fs from "node:fs";
import { connect } from "./lib.mjs";
const [port, out, setup] = process.argv.slice(2);
const c = await connect(port);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
await c.ev(`const w = window.require('@electron/remote').getCurrentWindow(); w.setSize(1204, 642); w.setOpacity(0.01); return 1;`);
await new Promise((r) => setTimeout(r, 400));
if (setup) console.log(JSON.stringify(await c.ev(fs.readFileSync(setup, "utf8")), null, 1));
await new Promise((r) => setTimeout(r, 700));
const s = await c.call("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(out, Buffer.from(s.data, "base64"));
await c.ev(`window.require('@electron/remote').getCurrentWindow().setOpacity(0); return 1;`);
console.log("saved " + out);
c.close();
