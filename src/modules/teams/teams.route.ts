import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.ts";
import { requireNotAuditor, requireRole } from "../../middleware/role.middleware.ts";
import * as teamsController from "./teams.controller.ts";

const router = Router();

router.use(authenticate);

// =============================================================================
// 1. TEAMS & CHANNELS (Static & Governance routes BEFORE /:teamId params)
// =============================================================================
router.get("/admin/all", requireRole("ADMIN"), teamsController.getAdminAllTeams);
router.post("/sync", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.syncTeam);
router.post("/custom", requireNotAuditor, teamsController.createCustomTeam);
router.get("/my", teamsController.getMyTeams);

// =============================================================================
// 2. VIDEO CONFERENCING & INTERACTIVE TOOLS
// =============================================================================
router.get("/webrtc/ice-servers", teamsController.getWebRtcIceServers);
router.post("/meetings", requireNotAuditor, teamsController.scheduleMeeting);
router.get("/meetings/:meetingId", teamsController.getMeetingDetail);
router.post("/meetings/:meetingId/join", requireNotAuditor, teamsController.joinMeeting);
router.post("/meetings/:meetingId/leave", requireNotAuditor, teamsController.leaveMeeting);
router.post("/meetings/:meetingId/raise-hand", requireNotAuditor, teamsController.raiseHand);
router.post("/meetings/:meetingId/lower-hand", requireNotAuditor, teamsController.lowerHand);
router.get("/meetings/:meetingId/hands", teamsController.getHandRaises);

router.post("/meetings/:meetingId/polls", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.createLivePoll);
router.post("/polls/:pollId/vote", requireNotAuditor, teamsController.voteLivePoll);
router.get("/polls/:pollId/results", teamsController.getPollResults);

router.put("/meetings/:meetingId/moderate", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.moderateMeeting);
router.put("/meetings/:meetingId/whiteboard", requireNotAuditor, teamsController.updateWhiteboard);

// =============================================================================
// 3. RECORDING & AUTO-ATTENDANCE
// =============================================================================
router.post("/meetings/:meetingId/end", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.endMeeting);
router.post("/meetings/:meetingId/sync-attendance", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.syncMeetingAttendance);
router.get("/meetings/:meetingId/attendance-report", requireRole("TEACHER", "ADMIN"), teamsController.getMeetingAttendanceReport);

// =============================================================================
// 4. REAL-TIME CHAT, CHANNEL GOVERNANCE & DIRECT MESSAGING
// =============================================================================
router.put("/presence", requireNotAuditor, teamsController.updatePresence);
router.post("/conversations/direct", requireNotAuditor, teamsController.getOrCreateDirectConversation);
router.post("/conversations/group", requireNotAuditor, teamsController.createGroupConversation);
router.get("/conversations", teamsController.getMyConversations);
router.post("/conversations/:conversationId/messages", requireNotAuditor, teamsController.sendDirectMessage);
router.get("/conversations/:conversationId/messages", teamsController.getDirectMessages);

router.put("/channels/:channelId", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.updateChannel);
router.delete("/channels/:channelId", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.deleteChannel);
router.get("/channels/:channelId/members", teamsController.getChannelMembers);
router.post("/channels/:channelId/members", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.addChannelMember);
router.delete("/channels/:channelId/members/:userId", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.removeChannelMember);

router.post("/channels/:channelId/messages", requireNotAuditor, teamsController.sendChannelMessage);
router.get("/channels/:channelId/messages", teamsController.getChannelMessages);

router.post("/messages/:messageId/react", requireNotAuditor, teamsController.reactToMessage);
router.put("/messages/:messageId/pin", requireNotAuditor, teamsController.pinMessage);
router.delete("/messages/:messageId", requireNotAuditor, teamsController.deleteMessage);

// =============================================================================
// 5. SHARED FILES & KANBAN TASKS
// =============================================================================
router.get("/channels/:channelId/files", teamsController.getChannelFiles);
router.post("/channels/:channelId/files", requireNotAuditor, teamsController.uploadChannelFile);

router.post("/channels/:channelId/tasks", requireNotAuditor, teamsController.createTask);
router.get("/channels/:channelId/tasks", teamsController.getChannelTasks);
router.put("/tasks/:taskId", requireNotAuditor, teamsController.updateTask);
router.delete("/tasks/:taskId", requireNotAuditor, teamsController.deleteTask);

// =============================================================================
// 6. CALENDAR & APPOINTMENTS & ACTIVITY FEED
// =============================================================================
router.get("/calendar", teamsController.getUnifiedCalendar);
router.post("/appointments", requireNotAuditor, requireRole("STUDENT"), teamsController.bookAppointment);
router.put("/appointments/:appointmentId/respond", requireNotAuditor, requireRole("TEACHER", "ADMIN"), teamsController.respondAppointment);
router.get("/appointments", teamsController.getMyAppointments);

router.get("/activity-feed", teamsController.getActivityFeed);
router.put("/activity-feed/:id/read", requireNotAuditor, teamsController.markActivityFeedRead);

// Dynamic Team Param Routes LAST
router.get("/:teamId", teamsController.getTeamDetail);
router.post("/:teamId/channels", requireNotAuditor, teamsController.createChannel);
router.delete("/:teamId", requireNotAuditor, requireRole("ADMIN"), teamsController.deleteTeam);

export default router;
