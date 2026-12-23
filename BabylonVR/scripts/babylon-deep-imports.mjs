// Build-time plugin: `import { Mesh } from "@babylonjs/core"` in the game's own code becomes an import of the one file that
// defines Mesh. The package's index file registers everything Babylon has (WebGPU, node materials, physics, splats...),
// so none of it could be left out of the bundle: about 4 MB of code the game never runs, parsed before the menu worked.
//
// What Babylon adds to its classes from separate files (picking, thin instances, the shadow and glow scene parts...) then
// has to be named: src/castaway/render/babylonParts.ts. Development (npm run dev) and the tests still use the index files.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const PACKAGES = ["@babylonjs/core", "@babylonjs/gui", "@babylonjs/materials"];

/** every name a package's index exports -> the file that defines it (the one with its registrations, never the .pure one) */
function exportMap(root) {
    const map = new Map(), seen = new Set();
    const file = (from, spec) => {
        const p = resolve(dirname(from), spec);
        return [p, `${p}.js`, join(p, "index.js")].find((f) => f.endsWith(".js") && existsSync(f)) ?? null;
    };
    const names = (f, home) => {
        const src = readFileSync(f, "utf8");
        const add = (n) => { if (n && n !== "default" && !map.has(n)) map.set(n, home); };
        for (const m of src.matchAll(/^export (?:declare )?(?:abstract )?(?:async )?(?:class|function\*?|const|let|var|enum) ([\w$]+)/gm)) add(m[1]);
        for (const m of src.matchAll(/^export \{([^}]*)\}( from "([^"]+)")?/gm)) {
            // (a named re-export: left to the file that does it, it can rename)
            for (const part of m[1].split(",")) add(part.trim().split(/\s+as\s+/).pop());
        }
        return src;
    };
    const walk = (f) => {
        if (seen.has(f)) return;
        seen.add(f);
        const full = f.endsWith(".pure.js") && existsSync(f.replace(".pure.js", ".js")) ? f.replace(".pure.js", ".js") : f;
        const src = names(f, full);
        for (const m of src.matchAll(/^export \* from "(\.[^"]+)"/gm)) {
            const t = file(f, m[1]);
            // (X.js re-exporting X.pure.js: the names belong to X.js)
            if (t) { if (t === f.replace(/\.js$/, ".pure.js")) { if (!seen.has(t)) { seen.add(t); names(t, f); } } else walk(t); }
        }
    };
    walk(join(root, "index.js"));
    for (const [n, f] of map) map.set(n, relative(root, f).replace(/\\/g, "/").replace(/\.js$/, ""));
    return map;
}

export default function babylonDeepImports(modules) {
    const maps = new Map();
    const mapOf = (p) => { if (!maps.has(p)) maps.set(p, exportMap(join(modules, p))); return maps.get(p); };
    const re = new RegExp(`^import\\s+(type\\s+)?\\{([^}]*)\\}\\s+from\\s+["'](${PACKAGES.join("|")})["'];?`, "gm");
    return {
        name: "babylon-deep-imports", apply: "build", enforce: "pre",
        transform(code, id) {
            if (id.includes("node_modules") || !/\.ts$/.test(id) || !code.includes("@babylonjs/")) return null;
            const out = code.replace(re, (all, type, list, pkg) => {
                const byFile = new Map();
                if (!type) for (const raw of list.replace(/\/\/.*$/gm, "").split(",")) {
                    const s = raw.trim();
                    if (!s || s.startsWith("type ")) continue;
                    const n = s.split(/\s+as\s+/)[0], f = mapOf(pkg).get(n);
                    // (a type imported without the word "type" is not in the map: it leaves no code behind)
                    if (!f) { this.warn(`${id}: ${n} is not a value of ${pkg}`); continue; }
                    byFile.set(f, [...(byFile.get(f) ?? []), s]);
                }
                // (on as many lines as before, so error positions stay right)
                return [...byFile].map(([f, s]) => `import { ${s.join(", ")} } from "${pkg}/${f}";`).join(" ") + "\n".repeat(all.split("\n").length - 1);
            });
            if (/from\s+["']@babylonjs\/(core|gui|materials)["']/.test(out)) this.error(`${id}: an import of a whole Babylon package is left (use import { names })`);
            return out === code ? null : { code: out, map: null };
        },
    };
}
