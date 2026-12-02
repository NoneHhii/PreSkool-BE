import fs from "fs";
import path from "path";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";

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

export const LMS_UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "lms");
fs.mkdirSync(LMS_UPLOAD_DIR, { recursive: true });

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

export const uploadCourseFile = multer({
    storage: lmsDiskStorage,
    limits: {
        fileSize: 25 * 1024 * 1024, // 25MB
    },
    fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!ext || !ALLOWED_COURSE_EXTENSIONS.has(ext)) {
            return cb(
                new Error(
                    `Định dạng tệp "${ext || "không xác định"}" không được hỗ trợ. Hỗ trợ PDF, Office, Ảnh, Video/Audio, ZIP/RAR/TXT (tối đa 25MB).`
                )
            );
        }
        cb(null, true);
    },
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

    uploadCourseFile.any()(req, res, (err: any) => {
        if (err) {
            const isSizeError = err?.code === "LIMIT_FILE_SIZE";
            return res.status(400).json({
                statusCode: 400,
                errorCode: isSizeError ? "FILE_TOO_LARGE" : "UPLOAD_ERROR",
                message: isSizeError
                    ? "Dung lượng tệp vượt quá giới hạn cho phép (tối đa 25MB)."
                    : err?.message || "Tải tệp lên thất bại.",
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
