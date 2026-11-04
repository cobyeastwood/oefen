type OkBody = Record<string, unknown>;

export function okResponse(body: OkBody) {
  return {
    statusCode: 200,
    body: JSON.stringify({ ok: true, ...body }),
  };
}

export function errorResponse(message: string, statusCode = 500) {
  return {
    statusCode,
    body: JSON.stringify({ ok: false, error: message }),
  };
}
