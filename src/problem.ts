export function problem(status: number, title: string, detail?: string): Response {
  const body = { type: "about:blank", title, status, ...(detail === undefined ? {} : { detail }) };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}
