# Profiles and watch groups

A profile is one person's watch history on the Apple TV: a name, an avatar colour and the
time it was created. A watch group is a set of profiles that watch together. The server
creates one group, `Together`, with no members. Apps create and edit profiles and edit groups
through the API (see [The HTTP API](api.md)). Deleting a profile is a host command only.

Limits: at most 12 profiles, and at most 12 members in a group. Names follow the same rules as
device names, and two profiles can share a name.

Run the commands in the container that has the `/data` volume, as for pairing (see
[Pairing a device](pairing.md) for the `docker exec` form):

```sh
docker compose exec loveseattv-server /nodejs/bin/node src/cli.ts profiles
```

## List profiles

`profiles` prints one line per profile, oldest first: the id, the name, the avatar colour and
the time it was created.

```text
0f2c6a1e-3b7d-4e0a-9d51-8c4f2a7b1e33  Sam  velvet  2026-12-14T10:00:00.000Z
```

With none, it prints `No profiles.`

## List watch groups

`watch-groups` prints one line per group: the id, the name and the member count.

```text
5d1e7c90-2a44-4b6f-8e0c-91b3d6a0f7e2  Together  2 members
```

## Delete a profile

```sh
docker compose exec loveseattv-server /nodejs/bin/node src/cli.ts delete-profile <profileId>
```

It prints `Deleted <profileId>`. An unknown id prints `No profile with id <profileId>.` and
exits with status 1. Deleting a profile removes it from every group it belonged to; the groups
stay. Wrong usage prints the usage line and exits with status 2.
