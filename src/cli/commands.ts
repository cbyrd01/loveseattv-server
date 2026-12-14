import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { deleteDevice, listDevices } from "../auth/devices.ts";
import { startPairing } from "../auth/pairing.ts";
import { deleteProfile, listProfiles } from "../profiles/profiles.ts";
import { listWatchGroups } from "../profiles/watch-groups.ts";

export type CommandDeps = {
  orm: NodeSQLiteDatabase;
  now: () => Date;
  out: (line: string) => void;
  err: (line: string) => void;
};

const USAGE =
  "Usage: cli.ts pair | devices | revoke <deviceId> | profiles | watch-groups | delete-profile <profileId>";

// The host commands have no logger; an unreadable avatar still lists with its fallback colour.
const ignoreUnreadable = () => undefined;

function pair({ orm, now, out }: CommandDeps): number {
  const { code, expiresAt } = startPairing(orm, now());
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  out(`Pairing code: ${spaced} (expires ${expiresAt.slice(11, 16)} UTC, single use)`);
  return 0;
}

function devices({ orm, out }: CommandDeps): number {
  const all = listDevices(orm);
  if (all.length === 0) {
    out("No devices are paired.");
  }
  for (const device of all) {
    out(`${device.id}  ${device.name}  ${device.pairedAt}`);
  }
  return 0;
}

function revoke(id: string, { orm, out, err }: CommandDeps): number {
  if (!deleteDevice(orm, id)) {
    err(`No device with id ${id}.`);
    return 1;
  }
  out(`Revoked ${id}`);
  return 0;
}

function profiles({ orm, out }: CommandDeps): number {
  const all = listProfiles(orm, ignoreUnreadable);
  if (all.length === 0) {
    out("No profiles.");
  }
  for (const profile of all) {
    out(`${profile.id}  ${profile.name}  ${profile.avatar.color}  ${profile.createdAt}`);
  }
  return 0;
}

function watchGroups({ orm, out }: CommandDeps): number {
  for (const group of listWatchGroups(orm, ignoreUnreadable)) {
    const count = group.memberIds.length;
    out(`${group.id}  ${group.name}  ${count} ${count === 1 ? "member" : "members"}`);
  }
  return 0;
}

function removeProfile(id: string, { orm, out, err }: CommandDeps): number {
  if (!deleteProfile(orm, id)) {
    err(`No profile with id ${id}.`);
    return 1;
  }
  out(`Deleted ${id}`);
  return 0;
}

type Command = { arity: number; run: (args: string[], deps: CommandDeps) => number };

const COMMANDS = new Map<string, Command>([
  ["pair", { arity: 0, run: (_args, deps) => pair(deps) }],
  ["devices", { arity: 0, run: (_args, deps) => devices(deps) }],
  ["revoke", { arity: 1, run: ([id], deps) => revoke(id ?? "", deps) }],
  ["profiles", { arity: 0, run: (_args, deps) => profiles(deps) }],
  ["watch-groups", { arity: 0, run: (_args, deps) => watchGroups(deps) }],
  ["delete-profile", { arity: 1, run: ([id], deps) => removeProfile(id ?? "", deps) }],
]);

/** Runs one host command and returns the process exit code. */
export function runCommand(args: string[], deps: CommandDeps): number {
  const [name, ...rest] = args;
  const command = name === undefined ? undefined : COMMANDS.get(name);
  if (command === undefined || rest.length !== command.arity) {
    deps.err(USAGE);
    return 2;
  }
  return command.run(rest, deps);
}
