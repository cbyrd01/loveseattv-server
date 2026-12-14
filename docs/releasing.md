# Releasing

A tag `vX.Y.Z-<pre>` on `main` publishes both images to GHCR through
`.github/workflows/publish.yml`:

- `ghcr.io/cbyrd01/loveseattv-server:X.Y.Z-<pre>`, the standalone image;
- `ghcr.io/cbyrd01/loveseattv-server-ha:X.Y.Z-<pre>`, the Home Assistant app image.

Each is a multi-architecture image (amd64 and arm64), with `X.Y.Z-<pre>-amd64` and
`X.Y.Z-<pre>-arm64` tags for the single-architecture images behind it. No `latest` tag is
pushed.

Every release is a prerelease for now. The workflow refuses any tag that isn't a semver
prerelease (`v0.1.0` fails; `v0.1.0-alpha.2`, `v0.2.0-beta.1` and `v1.0.0-rc.1` publish), and
the Home Assistant app is marked `stage: experimental`. The tags are mutable: rerunning the
workflow for a tag replaces its images. GHCR tag immutability is not turned on.

## Steps

1. In a pull request, set the new version in both `package.json` (`version`) and
   `home-assistant/loveseattv/config.yaml` (`version`), and update the OpenAPI snapshot
   (`scripts/test-in-container.sh -u test/openapi.test.ts`), whose `info.version` follows
   `package.json`. A test fails if the two version fields differ.
2. Merge it, then tag that commit on `main` and push the tag:

   ```sh
   git fetch origin
   git tag v0.1.0-alpha.1 origin/main
   git push origin v0.1.0-alpha.1
   ```

3. The workflow checks that the tag, `package.json` and the app config agree, builds each
   architecture on its own runner and joins them. A tag that doesn't match fails in the first
   job and publishes nothing.

After the first release, set both packages to public on GitHub (each package's settings, "Danger
zone", "Change visibility"). GHCR makes new packages private, and Home Assistant and
`docker pull` can't fetch a private image without credentials.

## Licences

The images carry `/app/LICENSE` and `/app/THIRD-PARTY-NOTICES.md`. `test/licenses.test.ts`
fails the gate when a production dependency's licence is outside the allow-list (MIT, ISC,
Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD, `MIT OR Apache-2.0`), or when a package ships no
licence text and `THIRD-PARTY-NOTICES.md` doesn't carry it. A new licence needs a decision, not
only an entry in the list.
