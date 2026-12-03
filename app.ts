import express from "express";
import cors from "cors";
import path from "path";
import authRoute from "./src/routes/auth/auth.route.ts"
import userRoute from "./src/modules/user/user.route.ts"

import academicRoute from "./src/modules/academic/academic.route.ts"
import studentRoute from "./src/modules/student/student.route.ts"
import registrationRoute from "./src/modules/registration/registration.route.ts"
import examinationRoute from "./src/modules/examination/examination.route.ts"
import financeRoute from "./src/modules/finance/finance.route.ts"
import affairsRoute from "./src/modules/affairs/affairs.route.ts"
import teacherRoute from "./src/modules/teacher/teacher.route.ts"
import lmsRoute from "./src/modules/lms/lms.route.ts"
import advisorRoute from "./src/modules/advisor/advisor.route.ts"
import teamsRoute from "./src/modules/teams/teams.route.ts"
import notificationRoute from "./src/modules/notification/notification.route.ts"
import fileRoute from "./src/modules/file/file.route.ts"
import { authenticate } from "./src/middleware/auth.middleware.ts";
import { requireNotAuditor } from "./src/middleware/role.middleware.ts";
import { handleOptionalCourseFileUpload, UPLOAD_ROOT_DIR } from "./src/config/upload.ts";
import { uploadFile as uploadLmsFileHandler } from "./src/modules/lms/lms.controller.ts";
import { stripSensitiveKeys } from "./src/utils/prisma-select.ts";

const app = express();

app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);
        return callback(null, true); // Allow all origins for now to prevent CORS issues
    },
    credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use((_req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = (body: any) => originalJson(stripSensitiveKeys(body));
    next();
});
app.use("/uploads", express.static(UPLOAD_ROOT_DIR));

app.get(["/", "/health", "/api/health"], (req, res) => {
    res.json({
        status: "OK",
        message: "Preskool API & Realtime Server is healthy"
    });
});

app.use("/api/auth", authRoute);
app.use("/api/users", userRoute);
app.use("/api/v1/academic", academicRoute);
app.use("/api/v1/students", studentRoute);
app.use("/api/v1/student", studentRoute);
app.use("/api/v1/registration", registrationRoute);
app.use("/api/v1/examination", examinationRoute);
app.use("/api/v1/finance", financeRoute);
app.use("/api/v1/affairs", affairsRoute);
app.use("/api/v1/teacher", teacherRoute);
app.use("/api/v1/lms", lmsRoute);
app.post("/api/v1/upload", authenticate, requireNotAuditor, handleOptionalCourseFileUpload, uploadLmsFileHandler);
app.use("/api/v1/files", fileRoute);
app.use("/api/v1/advisor", advisorRoute);
app.use("/api/v1/teams", teamsRoute);
app.use("/api/v1/notifications", notificationRoute);

export default app;