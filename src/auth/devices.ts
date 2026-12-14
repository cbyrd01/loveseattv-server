import { asc, eq } from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { devices } from "../schema.ts";
import { sha256Hex } from "./secrets.ts";

export type Device = { id: string; name: string; pairedAt: string };

const publicColumns = { id: devices.id, name: devices.name, pairedAt: devices.pairedAt };

export function findDeviceByToken(orm: NodeSQLiteDatabase, token: string): Device | undefined {
  return orm
    .select(publicColumns)
    .from(devices)
    .where(eq(devices.tokenHash, sha256Hex(token)))
    .get();
}

/** Every paired device, oldest first. */
export function listDevices(orm: NodeSQLiteDatabase): Device[] {
  return orm
    .select(publicColumns)
    .from(devices)
    .orderBy(asc(devices.pairedAt), asc(devices.id))
    .all();
}

/** Returns whether a device with this id existed. */
export function deleteDevice(orm: NodeSQLiteDatabase, id: string): boolean {
  return orm.delete(devices).where(eq(devices.id, id)).run().changes > 0;
}
