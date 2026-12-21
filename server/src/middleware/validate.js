/**
 * Validates req.body, req.query or req.params against a Zod schema.
 * On success, the parsed (trimmed, typed) data is stored in req.validated[source].
 * On failure, the ZodError goes to the central error handler (400).
 *
 * Express 5 makes req.query a read-only getter, so parsed data is never written
 * back to req.query.
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const input = req[source] ?? {};
    const result = schema.safeParse(input);

    if (!result.success) {
      next(result.error);
      return;
    }

    req.validated = { ...(req.validated ?? {}), [source]: result.data };
    next();
  };
}
