#!/usr/bin/env node
// Encrypts the private photos on this computer and publishes them. See README.md.
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { encryptPhotos } from "./encrypt.mjs";
import { pack } from "./pack.mjs";
import { createKey } from "./seal.mjs";

// Outside the repository, so nothing in it can be committed by accident.
const FOLDER = process.env.PRIVATE_PHOTOS_FOLDER ?? join(homedir(), "private-photos");
const SITE = process.env.PRIVATE_PHOTOS_SITE ?? "https://thilohohlt.com";
const PHOTOS = join(FOLDER, "photos");
const PEOPLE = join(FOLDER, "people.json");
const LOCK = join(FOLDER, "publishing");
const RELEASE = "private-photos";
// The checks run first if they have not passed in the last days.
const LONGEST_DEPLOY = 45 * 60 * 1000;
const POLL_INTERVAL = 10 * 1000;
const USAGE = `Usage: ./private-photos/manage.mjs <command>

  add <name>      give someone access and get the key and the link for them
  remove <name>   end the access of one person; everyone else keeps theirs
  list            show everyone with access, with their links
  publish         publish the photos in ${PHOTOS}`;

const linkFor = (key) => `https://thilohohlt.com/photography/#key=${key}`;

const readPeople = async () => {
  try {
    return JSON.parse(await readFile(PEOPLE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
};

const savePeople = async (people) => {
  // First into another file, so an interruption cannot destroy the keys.
  await writeFile(`${PEOPLE}.new`, `${JSON.stringify(people, null, 2)}\n`, { mode: 0o600 });
  await rename(`${PEOPLE}.new`, PEOPLE);
};

// Two at a time could publish the access of someone who was just removed.
const oneAtATime = async (task) => {
  await writeFile(LOCK, "", { flag: "wx" }).catch(() => {
    throw new Error(`Another command is still publishing. If not, delete ${LOCK} and try again.`);
  });
  try {
    await task();
  } finally {
    await rm(LOCK);
  }
};

const run = (command, ...options) => {
  const { error, status, stdout, stderr } = spawnSync(command, options, { cwd: import.meta.dirname, encoding: "utf8" });
  if (error?.code === "ENOENT") throw new Error(`"${command}" is not installed. See private-photos/README.md.`);
  return { isDone: status === 0, output: stdout, message: stderr };
};

const mustRun = (command, ...options) => {
  const { isDone, output, message } = run(command, ...options);
  if (!isDone) throw new Error(`"${command} ${options.slice(0, 2).join(" ")}" failed: ${message}`);
  return output;
};

const upload = (archive) => {
  if (!run("gh", "release", "view", RELEASE).isDone) {
    mustRun("gh", "release", "create", RELEASE, "--latest=false", "--title", "Private photos", "--notes", "Encrypted. The website shows them to people with a key.");
  }
  // A release, because Git would keep replaced photos forever. This deletes them.
  mustRun("gh", "release", "upload", RELEASE, archive, "--clobber");
  mustRun("gh", "workflow", "run", "deploy.yml", "--ref", "main");
};

const liveIndex = async () => {
  try {
    return await (await fetch(`${SITE}/photography/private/index.json?${Date.now()}`)).text();
  } catch {
    return undefined;
  }
};

const waitUntilLive = async (index) => {
  const end = Date.now() + LONGEST_DEPLOY;
  while (await liveIndex() !== index) {
    if (Date.now() > end) throw new Error("The website still shows the previous version. See why the last deploy failed: gh run list --workflow deploy.yml");
    await wait(POLL_INTERVAL);
  }
};

// Each deploy leaves a copy of the site there for a day, which anyone can download.
const deleteOldCopies = () => {
  const ids = mustRun("gh", "api", "repos/{owner}/{repo}/actions/artifacts?name=github-pages&per_page=100", "--jq", ".artifacts[] | select(.expired | not) | .id");
  for (const id of ids.split("\n").filter(Boolean)) mustRun("gh", "api", `repos/{owner}/{repo}/actions/artifacts/${id}`, "--method", "DELETE");
};

const publish = async () => {
  const people = await readPeople();
  // On another computer, this would end everyone's access.
  if (!people) throw new Error(`${PEOPLE} does not exist. Start with "add", or bring back your copy.`);
  const keys = Object.values(people);
  const work = await mkdtemp(join(tmpdir(), "private-photos-"));
  try {
    console.log("Encrypting the photos…");
    const site = join(work, "site");
    const count = await encryptPhotos(PHOTOS, keys, site);
    const archive = join(work, "private-photos.tar");
    await pack(site, archive);
    console.log("Uploading…");
    upload(archive);
    console.log("Waiting until the website shows it, which can take 25 minutes…");
    await waitUntilLive(await readFile(join(site, "index.json"), "utf8"));
    deleteOldCopies();
    console.log(`Done. Photos: ${count}. People with access: ${keys.length}.`);
  } finally {
    await rm(work, { recursive: true });
  }
};

const add = async (name) => {
  const people = await readPeople() ?? {};
  if (Object.hasOwn(people, name)) throw new Error(`"${name}" already has access.`);
  const key = createKey();
  await savePeople({ ...people, [name]: key });
  console.log(`Key for ${name}:\n${key}\n\nOr as a link:\n${linkFor(key)}\n\nSend one of them only to ${name}, in an encrypted messenger such as Signal. It works as soon as this is done:\n`);
  await publish().catch((error) => {
    throw new Error(`${error.message}\nThe key of ${name} does not work yet. Run "publish" to try again.`);
  });
};

const remove = async (name) => {
  const { [name]: key, ...others } = await readPeople() ?? {};
  if (!key) throw new Error(`"${name}" has no access. "list" shows the names.`);
  await savePeople(others);
  await publish().catch((error) => {
    throw new Error(`${error.message}\n${name} can still open the photos on the website. Run "publish" until it says "Done".`);
  });
};

const list = async () => {
  const people = Object.entries(await readPeople() ?? {});
  console.log(people.map(([name, key]) => `${name}\n  ${linkFor(key)}`).join("\n") || "No one has access yet.");
};

const COMMANDS = {
  add: (name) => oneAtATime(() => add(name)),
  remove: (name) => oneAtATime(() => remove(name)),
  publish: () => oneAtATime(publish),
  list,
};
const [command, ...words] = process.argv.slice(2);
const name = words.join(" ").trim();

if (!Object.hasOwn(COMMANDS, command ?? "") || (["add", "remove"].includes(command) && !name)) {
  console.error(USAGE);
  process.exit(1);
}
try {
  await mkdir(PHOTOS, { recursive: true });
  // Only for this user of the computer.
  await chmod(FOLDER, 0o700);
  await COMMANDS[command](name);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
