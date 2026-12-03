import fs from "fs";
import os from "os";
import path from "path";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import prisma from "./prisma.ts";
import {
    inferCloudinaryResourceType,
    isCloudinaryConfigured,
    uploadBufferToCloudinary,
} from "./cloudinary.ts";

const memoryStorage = multer.memoryStorage();

export const uploadExcel = multer({
    storage: memoryStorage,
    limits: {
        fileSize: 5 * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
        const allowedExtensions = [".xlsx", ".xls"];
        const extension = file.originalname
            .toLowerCase()
            .slice(file.originalname.lastIndexOf("."));

        if (!allowedExtensions.includes(extension)) {
            return cb(new Error("Only Excel files are allowed"));
        }

        cb(null, true);
    },
});

export const IS_SERVERLESS = Boolean(
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
);
export const MAX_UPLOAD_FILE_SIZE_MB = IS_SERVERLESS ? 4 : 25;
export const getMaxUploadFileSizeMb = () =>
    process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
        ? 4
        : 25;
export const UPLOAD_ROOT_DIR = IS_SERVERLESS
    ? path.join(os.tmpdir(), "uploads")
    : path.resolve(process.cwd(), "uploads");
export const LMS_UPLOAD_DIR = path.join(UPLOAD_ROOT_DIR, "lms");

const ALLOWED_COURSE_EXTENSIONS = new Set([
    ".pdf",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
    ".xls",
    ".xlsx",
    ".txt",
    ".csv",
    ".md",
    ".zip",
    ".rar",
    ".7z",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".mp4",
    ".webm",
    ".mp3",
    ".json",
]);

function normalizeOriginalName(rawName: string): string {
    // Fix UTF-8 filenames decoded as latin1 by busboy/multer if applicable
    try {
        const decoded = Buffer.from(rawName, "latin1").toString("utf8");
        if (decoded && !decoded.includes("\ufffd") && decoded !== rawName) {
            return decoded;
        }
    } catch {
        // Fallback to rawName
    }
    return rawName;
}

const lmsDiskStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        fs.mkdirSync(LMS_UPLOAD_DIR, { recursive: true });
        cb(null, LMS_UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
        const normalized = normalizeOriginalName(file.originalname);
        const ext = path.extname(normalized).toLowerCase();
        const rawBase = path.basename(normalized, ext);
        const safeBase =
            rawBase
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-zA-Z0-9_-]+/g, "-")
                .replace(/^-+|-+$/g, "")
                .slice(0, 60) || "file";
        const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
        cb(null, `${uniqueSuffix}-${safeBase}${ext}`);
    },
});

const courseFileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ext || !ALLOWED_COURSE_EXTENSIONS.has(ext)) {
        return cb(
            new Error(
                `Định dạng tệp "${ext || "không xác định"}" không được hỗ trợ. Hỗ trợ PDF, Office, Ảnh, Video/Audio, ZIP/RAR/TXT (tối đa 25MB).`
            )
        );
    }
    cb(null, true);
};

export const uploadCourseFile = multer({
    storage: lmsDiskStorage,
    limits: {
        fileSize: MAX_UPLOAD_FILE_SIZE_MB * 1024 * 1024,
    },
    fileFilter: courseFileFilter,
});

export const uploadCourseFileMemory = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_UPLOAD_FILE_SIZE_MB * 1024 * 1024,
    },
    fileFilter: courseFileFilter,
});

export const inferMaterialType = (
    filename: string,
    mimeType?: string
): "PDF" | "DOCX" | "PPTX" | "VIDEO" | "LINK" => {
    const ext = path.extname(filename).toLowerCase();
    if (ext === ".pdf" || mimeType === "application/pdf") return "PDF";
    if (ext === ".ppt" || ext === ".pptx") return "PPTX";
    if (ext === ".doc" || ext === ".docx") return "DOCX";
    if ([".mp4", ".webm"].includes(ext) || mimeType?.startsWith("video/")) return "VIDEO";
    return "LINK";
};

export const handleOptionalCourseFileUpload = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    if (!req.is("multipart/form-data")) {
        return next();
    }

    const activeUploader = isCloudinaryConfigured() ? uploadCourseFileMemory : uploadCourseFile;
    activeUploader.any()(req, res, (err: any) => {
        if (err) {
            const isSizeError = err?.code === "LIMIT_FILE_SIZE";
            return res.status(400).json({
                statusCode: 400,
                errorCode: "FILE_TOO_LARGE_OR_INVALID_TYPE",
                message: isSizeError
                    ? "Dung lượng tệp vượt quá giới hạn cho phép (tối đa 25MB)."
                    : err?.message || "Định dạng hoặc dung lượng tệp không hợp lệ.",
            });
        }

        const files = req.files as Express.Multer.File[] | undefined;
        if (!req.file && Array.isArray(files) && files.length > 0) {
            req.file = files[0];
        }
        return next();
    });
};

export const buildUploadedFilePayload = (req: Request, file: Express.Multer.File) => {
    const relativePath = `/uploads/lms/${file.filename}`;
    const host = req.get("host");
    const fullUrl = host ? `${req.protocol}://${host}${relativePath}` : relativePath;
    const originalName = normalizeOriginalName(file.originalname);

    return {
        url: fullUrl,
        path: relativePath,
        fileName: file.filename,
        originalName,
        mimeType: file.mimetype,
        size: file.size,
        materialType: inferMaterialType(originalName, file.mimetype),
    };
};

export const resolveUploadedFilePayload = async (
    req: Request,
    file: Express.Multer.File,
    scope: string = "GENERAL"
) => {
    const originalName = normalizeOriginalName(file.originalname);

    if (isCloudinaryConfigured() && file.buffer) {
        const cleanScope = scope.toLowerCase().replace(/[^a-z0-9_-]/g, "") || "general";
        const cloudRes = await uploadBufferToCloudinary(file.buffer, {
            originalName,
            mimeType: file.mimetype,
            folder: `preskool/${cleanScope}`,
        });

        return {
            url: cloudRes.url,
            path: cloudRes.url,
            fileName: cloudRes.publicId,
            storageKey: cloudRes.publicId,
            provider: "CLOUDINARY" as const,
            resourceType: cloudRes.resourceType,
            originalName,
            mimeType: file.mimetype,
            size: file.size,
            materialType: inferMaterialType(originalName, file.mimetype),
        };
    }

    const localPayload = buildUploadedFilePayload(req, file);
    return {
        ...localPayload,
        storageKey: file.filename,
        provider: "LOCAL" as const,
        resourceType: inferCloudinaryResourceType(file.mimetype, originalName),
    };
};

export const persistUploadedFile = async (
    req: Request,
    file: Express.Multer.File,
    uploadedById: string,
    scope: string = "GENERAL"
) => {
    const payload = await resolveUploadedFilePayload(req, file, scope);
    const saved = await prisma.uploadedFile.create({
        data: {
            originalName: payload.originalName,
            mimeType: file.mimetype || "application/octet-stream",
            sizeBytes: file.size,
            storageKey: payload.storageKey,
            url: payload.url,
            uploadedById,
            scope,
        },
    });
    return {
        ...payload,
        id: saved.id,
        storageKey: saved.storageKey,
        sizeBytes: saved.sizeBytes,
        scope: saved.scope,
        uploadedAt: saved.createdAt,
    };
};
