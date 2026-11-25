const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

/** Package.json
 * Replace workspace @zuzjs/* package versions with their current semver
 * from the monorepo before committing the standalone boilerplate repo.
 */
const packageJsonPath = path.join(__dirname, "package.json");
const backupPath = path.join(__dirname, "package.json.bak");
const packagesRoot = path.resolve(__dirname, "../../packages");

const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
fs.writeFileSync(backupPath, JSON.stringify(packageJson, null, 2));

const packages = [
    { id: "core", name: "@zuzjs/core" },
    { id: "flare-client", name: "@zuzjs/flare" },
    { id: "flare-admin", name: "@zuzjs/flare-admin" },
    { id: "hooks", name: "@zuzjs/hooks" },
    { id: "logger", name: "@zuzjs/logger" },
    { id: "store", name: "@zuzjs/store" },
    { id: "ui", name: "@zuzjs/ui" },
];

for (const pack of packages) {
    const packPath = path.join(packagesRoot, pack.id, "package.json");
    if (!fs.existsSync(packPath)) continue;
    const packJson = JSON.parse(fs.readFileSync(packPath, "utf8"));
    packageJson.dependencies[pack.name] = `^${packJson.version}`;
}

const [_major, _minor, _patch] = packageJson.version.split(".");

let major = +_major;
let minor = +_minor;
let patch = +_patch;

if (patch < 99) {
    patch += 1;
} else {
    patch = 0;
    if (minor < 99) {
        minor += 1;
    } else {
        minor = 0;
        major += 1;
    }
}

packageJson.version = `${major}.${minor}.${patch}`;

fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));

execSync("git add package.json", { stdio: "inherit" });
