import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { deleteDevice, listDevices } from "../auth/devices.ts";
import { startPairing } from "../auth/pairing.ts";

export type CommandDeps = {
  orm: NodeSQLiteDatabase;
  now: () => Date;
  out: (line: string) => void;
  err: (line: string) => void;
};

const USAGE = "Usage: cli.ts pair | devices | revoke <deviceId>";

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

/** Runs one host command and returns the process exit code. */
export function runCommand(args: string[], deps: CommandDeps): number {
  const [command, id] = args;
  if (command === "pair" && args.length === 1) {
    return pair(deps);
  }
  if (command === "devices" && args.length === 1) {
    return devices(deps);
  }
  if (command === "revoke" && id !== undefined && args.length === 2) {
    return revoke(id, deps);
  }
  deps.err(USAGE);
  return 2;
}
