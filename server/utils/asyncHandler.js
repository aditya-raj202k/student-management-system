/** Express 4 does not forward rejected async handlers to error middleware. */
export const wrap = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
