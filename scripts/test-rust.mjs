// Runs the Rust unit tests. On Windows, Tauri's test binaries need the Common Controls 6 manifest that
// tauri-build only gives the app itself. It is linked in here, in a target folder of its own so the
// flags do not invalidate the normal build.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri");
const env = { ...process.env };

if (process.platform === "win32") {
  const target = join(cwd, "target", "tests");
  mkdirSync(target, { recursive: true });
  const manifest = join(target, "test.manifest");
  writeFileSync(
    manifest,
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
</assembly>
`,
  );
  env.CARGO_TARGET_DIR = target;
  env.RUSTFLAGS = `-C link-arg=/MANIFEST:EMBED -C link-arg=/MANIFESTINPUT:${manifest.replace(/\\/g, "/")}`;
}

const r = spawnSync("cargo", ["test", "--lib", ...process.argv.slice(2)], { cwd, env, stdio: "inherit" });
process.exit(r.status ?? 1);
