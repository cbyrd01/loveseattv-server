# The HTTP API

The contract is the OpenAPI 3.1 document the server serves at `/openapi.json`, committed as
`openapi/openapi.json`. This page covers the rules that the document states only in passing.

## Authentication

`GET /health` and `GET /openapi.json` are open. Under `/api/v1/`, every route needs a device's
bearer token except `POST /api/v1/pairing`, which issues one:

```http
Authorization: Bearer lstv_…
```

The scheme is case-insensitive and one or more spaces may follow it (RFC 6750). A missing,
malformed, unknown or revoked token gets 401 with `WWW-Authenticate: Bearer` and the problem
type `unauthorized`; the server doesn't say which. An unknown `/api/v1/` path also gets 401
without a valid token, and 404 with one.

Devices get a token by pairing: see [Pairing a device](pairing.md). A token doesn't expire; it
stops working when the device is revoked or unpairs itself.

## Endpoints

| Method and path | Token | Success |
|---|---|---|
| `POST /api/v1/pairing` with `{ "code", "deviceName" }` | no | 201 `{ "token", "deviceId" }` |
| `GET /api/v1/devices/current` | yes | 200 `{ "deviceId", "name", "pairedAt" }` |
| `DELETE /api/v1/devices/current` | yes | 204, the device and its token are gone |

`code` is six digits with no space. Responses that carry a token or device details send
`Cache-Control: no-store`.

## Device names

The server normalises `deviceName` to Unicode NFC and trims the ends. It then rejects, with 400
`validation-failed` pointing at `/deviceName`:

- control characters, and line and paragraph separators;
- format characters, which include the bidirectional controls, except U+200D (zero-width
  joiner), so emoji sequences survive;
- a name shorter than 1 or longer than 64 characters, counted as Unicode code points.

The OpenAPI document gives `maxLength: 64` as a guide; the code-point count is the rule.

## Limits and errors

A request body under `/api/v1/` may be at most 16 KiB; a larger one gets 413. Errors are
`application/problem+json` (RFC 9457); [API problems](api-problems.md) lists the types. The one
exception is `GET /health`: when the database doesn't answer, it returns 503 with its usual
`application/json` body and `"status": "unavailable"`.

JSON uses camelCase names, and times are ISO 8601 in UTC with milliseconds, such as
`2026-12-14T07:08:25.972Z`.
