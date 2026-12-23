import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

interface ValidatedParts {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

export function validate(schema: ZodType<ValidatedParts>) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsed = await schema.parseAsync({
        body: req.body ?? {},
        query: req.query,
        params: req.params,
      });

      if (parsed.body !== undefined) {
        req.body = parsed.body;
      }
      if (parsed.query !== undefined) {
        req.validatedQuery = parsed.query;
      }
      if (parsed.params !== undefined) {
        req.validatedParams = parsed.params;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
