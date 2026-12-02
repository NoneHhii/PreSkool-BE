import path from "path";
import { v2 as cloudinary } from "cloudinary";
import { AppError } from "../utils/errors.ts";

let cloudinaryConfigured = false;

export const isCloudinaryConfigured = (): boolean => {
    if (process.env.CLOUDINARY_URL && process.env.CLOUDINARY_URL.trim().length > 0) {
        return true;
    }
    return Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET
    );
};

const ensureCloudinaryConfigured = () => {
    if (cloudinaryConfigured) return;
    if (process.env.CLOUDINARY_URL && process.env.CLOUDINARY_URL.trim().length > 0) {
        cloudinary.config({ secure: true });
    } else {
        cloudinary.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET,
            secure: true,
        });
    }
    cloudinaryConfigured = true;
};

export const inferCloudinaryResourceType = (
    mimeType?: string,
    originalName?: string
): "image" | "video" | "raw" => {
    const lowerMime = (mimeType || "").toLowerCase();
    const ext = path.extname(originalName || "").toLowerCase();

    if (
        lowerMime.startsWith("image/") ||
        [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].includes(ext)
    ) {
        return "image";
    }
    if (
        lowerMime.startsWith("video/") ||
        lowerMime.startsWith("audio/") ||
        [".mp4", ".webm", ".mp3", ".wav", ".mov"].includes(ext)
    ) {
        return "video";
    }
    return "raw";
};

export const buildSafePublicId = (originalName: string, resourceType: "image" | "video" | "raw") => {
    const ext = path.extname(originalName).toLowerCase();
    const rawBase = path.basename(originalName, ext);
    const safeBase =
        rawBase
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60) || "file";
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    // Raw files in Cloudinary do not automatically get an extension unless present in public_id
    return resourceType === "raw" ? `${uniqueSuffix}-${safeBase}${ext}` : `${uniqueSuffix}-${safeBase}`;
};

export interface CloudinaryUploadResult {
    url: string;
    publicId: string;
    resourceType: "image" | "video" | "raw";
    bytes: number;
    format?: string;
}

export const uploadBufferToCloudinary = async (
    buffer: Buffer,
    opts: {
        originalName: string;
        mimeType?: string;
        folder?: string;
        publicId?: string;
    }
): Promise<CloudinaryUploadResult> => {
    if (!isCloudinaryConfigured()) {
        throw new AppError(
            500,
            "CLOUDINARY_NOT_CONFIGURED",
            "Cloudinary chưa được cấu hình biến môi trường (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET hoặc CLOUDINARY_URL)."
        );
    }

    ensureCloudinaryConfigured();
    const resourceType = inferCloudinaryResourceType(opts.mimeType, opts.originalName);
    const publicId = opts.publicId || buildSafePublicId(opts.originalName, resourceType);
    const folder = opts.folder || "preskool/general";

    return new Promise<CloudinaryUploadResult>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder,
                public_id: publicId,
                resource_type: resourceType,
                overwrite: false,
                access_mode: "public",
            },
            (error, result) => {
                if (error || !result) {
                    return reject(
                        new AppError(
                            502,
                            "CLOUDINARY_UPLOAD_FAILED",
                            `Tải tệp lên Cloudinary thất bại: ${error?.message || "Unknown error"}`
                        )
                    );
                }
                return resolve({
                    url: result.secure_url,
                    publicId: result.public_id,
                    resourceType: (result.resource_type as "image" | "video" | "raw") || resourceType,
                    bytes: result.bytes,
                    format: result.format,
                });
            }
        );

        stream.end(buffer);
    });
};

export const deleteFromCloudinary = async (
    publicId: string,
    resourceType: "image" | "video" | "raw" = "raw"
) => {
    if (!isCloudinaryConfigured() || !publicId) return { result: "skipped" };
    ensureCloudinaryConfigured();
    try {
        return await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    } catch {
        // Fallback across resource types if caller stored publicId without resourceType metadata
        for (const fallbackType of ["raw", "image", "video"] as const) {
            if (fallbackType === resourceType) continue;
            try {
                const res = await cloudinary.uploader.destroy(publicId, { resource_type: fallbackType });
                if (res?.result === "ok") return res;
            } catch {
                // ignore
            }
        }
        return { result: "not_found" };
    }
};
