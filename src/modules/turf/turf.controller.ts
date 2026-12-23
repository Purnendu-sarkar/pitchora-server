import type { NextFunction, Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import type {
  AdminListTurfsQuery,
  CreateTurfInput,
  ListMyTurfsQuery,
  ListPublicTurfsQuery,
  ModerateTurfInput,
  UpdateTurfInput,
} from "./turf.schema.js";
import {
  addTurfImages,
  assertCanUploadTurfImages,
  createTurf,
  deleteTurf,
  deleteTurfImage,
  getOwnerTurfById,
  getPublicTurfBySlug,
  listAdminTurfs,
  listOwnerTurfs,
  listPublicTurfs,
  moderateTurf,
  updateTurf,
} from "./turf.service.js";

export async function getPublicTurfs(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListPublicTurfsQuery;
  const { turfs, meta } = await listPublicTurfs(query);

  sendSuccess(res, {
    message: "Turfs retrieved successfully",
    data: turfs,
    meta,
  });
}

export async function getPublicTurf(
  req: Request,
  res: Response,
): Promise<void> {
  const { slug } = req.validatedParams as { slug: string };
  const turf = await getPublicTurfBySlug(slug);

  sendSuccess(res, {
    message: "Turf retrieved successfully",
    data: turf,
  });
}

export async function getMyTurfs(req: Request, res: Response): Promise<void> {
  const query = req.validatedQuery as ListMyTurfsQuery;
  const { turfs, meta } = await listOwnerTurfs(req.user!.id, query);

  sendSuccess(res, {
    message: "Your turfs retrieved successfully",
    data: turfs,
    meta,
  });
}

export async function getMyTurf(req: Request, res: Response): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const turf = await getOwnerTurfById(req.user!.id, id);

  sendSuccess(res, {
    message: "Turf retrieved successfully",
    data: turf,
  });
}

export async function createTurfHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const input = req.body as CreateTurfInput;
  const turf = await createTurf(req.user!.id, input);

  sendSuccess(res, {
    statusCode: 201,
    message: "Turf submitted for admin approval",
    data: turf,
  });
}

export async function updateTurfHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const input = req.body as UpdateTurfInput;
  const turf = await updateTurf(req.user!.id, id, input);

  sendSuccess(res, {
    message: "Turf updated and queued for approval",
    data: turf,
  });
}

export async function deleteTurfHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  await deleteTurf({ id: req.user!.id, role: req.user!.role }, id);

  sendSuccess(res, {
    message: "Turf deleted successfully",
  });
}

export async function verifyUploadPreconditions(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  await assertCanUploadTurfImages(
    { id: req.user!.id, role: req.user!.role },
    id,
  );
  next();
}

export async function uploadTurfImagesHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const files = Array.isArray(req.files) ? req.files : [];
  const turf = await addTurfImages(
    { id: req.user!.id, role: req.user!.role },
    id,
    files,
  );

  sendSuccess(res, {
    statusCode: 201,
    message: "Turf images uploaded successfully",
    data: turf,
  });
}

export async function deleteTurfImageHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id, imageId } = req.validatedParams as {
    id: string;
    imageId: string;
  };
  const turf = await deleteTurfImage(
    { id: req.user!.id, role: req.user!.role },
    id,
    imageId,
  );

  sendSuccess(res, {
    message: "Turf image deleted successfully",
    data: turf,
  });
}

export async function getAdminTurfs(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as AdminListTurfsQuery;
  const { turfs, meta } = await listAdminTurfs(query);

  sendSuccess(res, {
    message: "Admin turfs retrieved successfully",
    data: turfs,
    meta,
  });
}

export async function moderateTurfHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const input = req.body as ModerateTurfInput;
  const turf = await moderateTurf(id, input);

  sendSuccess(res, {
    message: `Turf marked as ${turf.status.toLowerCase()}`,
    data: turf,
  });
}
