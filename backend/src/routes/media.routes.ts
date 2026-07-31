import type { FastifyPluginAsync } from "fastify";
import { v2 as cloudinary } from "cloudinary";
import { nanoid } from "nanoid";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { requireAdmin } from "../lib/auth.js";
import { ApiError } from "../lib/http.js";
import { invalidateByPrefix } from "../lib/cache.js";

const signUploadSchema = z.object({
  type: z.enum(["IMAGE", "VIDEO", "AUDIO", "EMBED", "DOCUMENT"]),
  visualType: z
    .enum(["HERO", "LIFESTYLE", "STUDIO", "PERFORMANCE", "EDITORIAL", "PRESS", "COVER_ART", "MUSIC_VIDEO", "BACKDROP"])
    .optional(),
  folder: z.string().optional(),
});

export const mediaRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/sign-upload",
    { preHandler: [requireAdmin, app.csrfProtection] },
    async (request) => {
      const body = signUploadSchema.parse(request.body);

      if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
        throw new ApiError(501, "MEDIA_PROVIDER_MISSING", "Cloudinary credentials are not configured");
      }

    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });

    const timestamp = Math.round(Date.now() / 1000);
    const folder = `${env.CLOUDINARY_UPLOAD_FOLDER}/${body.folder || body.type.toLowerCase()}`;
    const publicId = `${folder}/${nanoid(12)}`;
    const signature = cloudinary.utils.api_sign_request(
      {
        timestamp,
        folder,
        public_id: publicId,
        overwrite: false,
      },
      env.CLOUDINARY_API_SECRET
    );

    return {
      provider: "cloudinary",
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder,
      publicId,
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/auto/upload`,
    };
  });

  app.post(
    "/assets",
    { preHandler: [requireAdmin, app.csrfProtection] },
    async (request) => {
    const body = z
      .object({
        type: z.enum(["IMAGE", "VIDEO", "AUDIO", "EMBED", "DOCUMENT"]),
        visualType: z
          .enum(["HERO", "LIFESTYLE", "STUDIO", "PERFORMANCE", "EDITORIAL", "PRESS", "COVER_ART", "MUSIC_VIDEO", "BACKDROP"])
          .optional(),
        provider: z.string(),
        publicId: z.string().optional(),
        url: z.string().url(),
        secureUrl: z.string().url().optional(),
        thumbnailUrl: z.string().url().optional(),
        alt: z.string().optional(),
        width: z.number().int().optional(),
        height: z.number().int().optional(),
        durationSec: z.number().int().optional(),
        bytes: z.number().int().optional(),
        mimeType: z.string().optional(),
        metadata: z.record(z.unknown()).optional(),
      })
      .parse(request.body);

    const { metadata, ...rest } = body;
    const asset = await prisma.mediaAsset.create({
      data: {
        ...rest,
        metadata: metadata as any,
      },
    });
    await invalidateByPrefix("public:");
    return { asset };
  });
};
