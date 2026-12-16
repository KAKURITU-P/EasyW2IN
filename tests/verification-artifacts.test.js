import { importProjectFile, validateProject } from "../src/core/project.js";
import { inspectPackage } from "../src/core/w2in.js";

const dir = new URL("../verification/runtime-check/", import.meta.url);
const artifacts = [
  { project: "vn-pad.ew2in", pkg: "vn-pad.w2in", name: "VN Pad (改善後)", id: "dev.kakuritu.vnpad", permissions: ["input.keyboard", "input.text"] },
  { project: "shortcut-pad.ew2in", pkg: "shortcut-pad.w2in", name: "Shortcut Pad (改善後)", id: "dev.kakuritu.shortcutpad", permissions: ["input.keyboard"] },
  { project: "touchpad.ew2in", pkg: "touchpad.w2in", name: "Touchpad (改善後)", id: "dev.kakuritu.touchpad", permissions: ["input.pointer", "input.scroll"] },
];

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

for (const artifact of artifacts) {
  Deno.test(`verification project ${artifact.project} imports and validates`, async () => {
    const bytes = await Deno.readFile(new URL(artifact.project, dir));
    const { project } = await importProjectFile(bytes);
    assert(project.name === artifact.name, `unexpected project name: ${project.name}`);
    assert(project.formatVersion === 2, "project uses the current format");
    const result = validateProject(project, { strict: true });
    assert(result.errors.length === 0, result.errors.join("; "));
    assert(project.chains.nodes.length > 0, "project has chain nodes");
    assert(project.export.packageId === artifact.id, "package id matches the package");
  });

  Deno.test(`verification package ${artifact.pkg} is intact`, async () => {
    const bytes = await Deno.readFile(new URL(artifact.pkg, dir));
    const result = await inspectPackage(bytes);
    assert(result.ok, (result.checks || []).filter((check) => check.status === "fail").map((check) => check.message).join("; "));
    assert(result.manifest.id === artifact.id, "manifest id");
    assert(result.signature.present === false, "verification packages are unsigned");
    const ids = (result.manifest.permissions?.required || []).map((entry) => entry.id).sort();
    assert(ids.join(",") === artifact.permissions.join(","), `permissions: ${ids.join(",")}`);
  });
}
