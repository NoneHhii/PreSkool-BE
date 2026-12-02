import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor } from "../../middleware/role.middleware.ts";
import * as notificationController from "./notification.controller.ts";

const router = Router();

router.use(authenticate);

router.get("/unified", notificationController.getUnifiedNotifications);
router.put("/read-all", requireNotAuditor, notificationController.markAllNotificationsRead);
router.put("/:id/read", requireNotAuditor, notificationController.markNotificationRead);

export default router;
