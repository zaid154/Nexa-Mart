export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body,
    query: req.query,
    params: req.params,
  });

  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join(", ");
    res.status(400);
    return next(new Error(message));
  }

  if (result.data.body) req.body = result.data.body;
  if (result.data.query) req.query = { ...req.query, ...result.data.query };
  if (result.data.params) req.params = { ...req.params, ...result.data.params };

  next();
};
