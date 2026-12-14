# API problems

The API reports errors as `application/problem+json` (RFC 9457). The `type` of a problem is a
link to the matching section below. Problems with no section (404, 500 and other plain HTTP
errors) use `type: "about:blank"`; read the status and `title`.

## validation-failed

Status 400. The request body failed validation, or isn't valid JSON. `errors` lists each
failure as `{ pointer, detail }`, where `pointer` is an RFC 6901 JSON Pointer into the request
body (`""` for the whole body, as when the body is not valid JSON). Fix the request and send it
again.

## invalid-code

Status 400. The pairing code was wrong, was already used, or no code is open. The server doesn't
say which. Ask for a new code if the user has none that is open.

## expired-code

Status 400. The open pairing code has expired, whatever code was sent: the server checks the
time before it compares the code. Ask for a new code.

## too-many-attempts

Status 429. Too many wrong codes were tried against the open code, so it is closed. The server
sends no `Retry-After` header: waiting doesn't help. Ask for a new code.

## unauthorized

Status 401. The request has no bearer token, or the token is not valid. The response carries
`WWW-Authenticate: Bearer`. Pair the device again to get a token.

## profile-not-found

Status 404. No profile has the id in the path. It may have been deleted since the client last
listed profiles; list them again.

## watch-group-not-found

Status 404. No watch group has the id in the path. List the watch groups again.

## too-many-profiles

Status 409. The server already holds 12 profiles, its limit. Nothing was created.
