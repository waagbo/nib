// Enforces the repository's invariants so they never need restating in prose:
// every skill lives at skills/<name>/SKILL.md, its frontmatter parses with
// `yaml` (the parser skill installers use), its `name` matches its folder,
// it is either a command or an internal skill, and README.md links it.
// The flow diagram's picture must be the one its draw.io source draws.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parseDocument } from "yaml";

const root = new URL("..", import.meta.url).pathname;
const skillsDir = join(root, "skills");
const readme = readFileSync(join(root, "README.md"), "utf8");
const failures = [];

function* skillFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* skillFiles(path);
    else if (entry.name === "SKILL.md") yield path;
  }
}

function checkSkill(file) {
  const where = relative(root, file);
  const parts = relative(skillsDir, file).split("/");
  if (parts.length !== 2) {
    return failures.push(`${where}: must sit at skills/<name>/SKILL.md`);
  }
  const folder = parts[0];

  const match = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return failures.push(`${where}: no frontmatter block`);

  const doc = parseDocument(match[1], { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0) {
    return failures.push(`${where}: ${doc.errors[0].message.split("\n")[0]}`);
  }
  const data = doc.toJS() ?? {};

  for (const key of ["name", "description"]) {
    if (typeof data[key] !== "string" || data[key].trim() === "") {
      failures.push(`${where}: missing \`${key}\``);
    }
  }
  if (typeof data.name === "string" && data.name !== folder) {
    failures.push(`${where}: name \`${data.name}\` must match folder \`${folder}\``);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(folder)) {
    failures.push(`${where}: folder must be lowercase-kebab-case`);
  }
  // A command is typed by the user; an internal skill is reached only by other
  // skills. Exactly one, so the `/nib:` menu shows the flow and nothing else.
  const command = data["disable-model-invocation"] === true;
  const internal = data["user-invocable"] === false;
  if (command === internal) {
    failures.push(
      `${where}: set exactly one of \`disable-model-invocation: true\` (command) or \`user-invocable: false\` (internal)`,
    );
  }
  if (!readme.includes(`(skills/${folder}/SKILL.md)`)) {
    failures.push(`${where}: not linked from README.md as (skills/${folder}/SKILL.md)`);
  }
}

const files = existsSync(skillsDir) ? [...skillFiles(skillsDir)] : [];
files.forEach(checkSkill);

const drawing = spawnSync("python3", ["skills/architecture/draw.py", "check", "docs/flow.drawio.svg"], { cwd: root, encoding: "utf8" });
if (drawing.status !== 0) failures.push((drawing.stderr || String(drawing.error)).trim());

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(
    `\n${failures.length} problem(s). Quote any frontmatter value containing ": " or starting with a YAML indicator character.`,
  );
  process.exit(1);
}
console.log(`${files.length} skill(s) OK.`);
