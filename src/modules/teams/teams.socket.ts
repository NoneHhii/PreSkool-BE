import { Server as SocketIOServer, Socket } from "socket.io";
import prisma from "../../config/prisma.ts";
import { verifyAccessToken } from "../../utils/jwt.ts";

interface SocketUserContext {
    id: string;
    role: "ADMIN" | "TEACHER" | "STUDENT";
    teacherId?: string;
}

async function isMeetingHostOrAdmin(meetingId: string, user: SocketUserContext): Promise<boolean> {
    if (user.role === "ADMIN") return true;
    const meeting = await prisma.teamMeeting.findUnique({
        where: { id: meetingId },
        select: {
            hostId: true,
            team: {
                select: {
                    class: { select: { teacherId: true } },
                    members: {
                        where: { userId: user.id, role: { in: ["OWNER", "MODERATOR"] } },
                        select: { id: true },
                    },
                },
            },
        },
    });
    if (!meeting) return false;
    if (meeting.hostId === user.id) return true;
    if (user.teacherId && meeting.team?.class?.teacherId === user.teacherId) return true;
    if ((meeting.team?.members?.length ?? 0) > 0) return true;
    return false;
}

const isSpoofedHostControlStroke = (stroke: any): boolean => {
    if (!stroke || typeof stroke !== "object") return false;
    if (stroke.__hostControl === true || stroke.hostControl === true) return true;
    const strokeType = typeof stroke.type === "string" ? stroke.type.toUpperCase() : "";
    return strokeType.startsWith("HOST_") || strokeType.startsWith("CONTROL_");
};

export const initTeamsSocket = (io: SocketIOServer) => {
    // Middleware for JWT + Active User verification on WebSocket connection
    io.use(async (socket: Socket, next) => {
        try {
            const rawAuth = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
            const token = typeof rawAuth === "string" ? rawAuth.replace(/^Bearer\s+/i, "").trim() : "";
            if (!token) {
                return next(new Error("Authentication token required"));
            }

            const decoded = verifyAccessToken(token);
            const dbUser = await prisma.user.findUnique({
                where: { id: decoded.userId },
                select: {
                    id: true,
                    role: true,
                    status: true,
                    teacher: { select: { id: true } },
                },
            });
            if (!dbUser || dbUser.status !== "ACTIVE") {
                return next(new Error("Unauthorized or inactive user"));
            }

            const ctx: SocketUserContext = {
                id: dbUser.id,
                role: dbUser.role,
                teacherId: dbUser.teacher?.id,
            };
            (socket as any).userId = dbUser.id;
            socket.data.user = ctx;
            next();
        } catch {
            next(new Error("Invalid token"));
        }
    });

    io.on("connection", async (socket: Socket) => {
        const userCtx = socket.data.user as SocketUserContext | undefined;
        const userId = userCtx?.id || (socket as any).userId;
        if (!userId || !userCtx) return;

        // 1. Set User Presence Online
        await prisma.user.update({
            where: { id: userId },
            data: { presenceStatus: "ONLINE", lastSeenAt: new Date() }
        }).catch(() => {});

        socket.broadcast.emit("presence_change", { userId, status: "ONLINE" });

        // Join user's personal room for direct notifications
        socket.join(`user_${userId}`);

        // 2. Room Subscriptions
        socket.on("join_channel", (channelId: string) => {
            socket.join(`channel_${channelId}`);
        });

        socket.on("leave_channel", (channelId: string) => {
            socket.leave(`channel_${channelId}`);
        });

        socket.on("join_conversation", (conversationId: string) => {
            socket.join(`conversation_${conversationId}`);
        });

        socket.on("join_meeting", (meetingId: string) => {
            socket.join(`meeting_${meetingId}`);
            socket.to(`meeting_${meetingId}`).emit("user_joined_meeting", { userId });
        });

        socket.on("leave_meeting", (meetingId: string) => {
            socket.leave(`meeting_${meetingId}`);
            socket.to(`meeting_${meetingId}`).emit("user_left_meeting", { userId });
        });

        // Waiting room / lobby request from student
        socket.on("lobby_request", (data: { meetingId: string; displayName?: string }) => {
            if (!data?.meetingId) return;
            socket.to(`meeting_${data.meetingId}`).emit("lobby_knock", {
                meetingId: data.meetingId,
                userId,
                displayName: data.displayName || null,
                requestedAt: new Date().toISOString(),
            });
        });

        // 3. Real-time Chat & Typing Indicators
        socket.on("typing", (data: { channelId?: string; conversationId?: string; isTyping: boolean; userName: string }) => {
            if (data.channelId) {
                socket.to(`channel_${data.channelId}`).emit("user_typing", { userId, userName: data.userName, isTyping: data.isTyping });
            } else if (data.conversationId) {
                socket.to(`conversation_${data.conversationId}`).emit("user_typing", { userId, userName: data.userName, isTyping: data.isTyping });
            }
        });

        socket.on("channel_message", (data: { channelId: string; message: any }) => {
            io.to(`channel_${data.channelId}`).emit("new_channel_message", data.message);
        });

        socket.on("direct_message", (data: { conversationId: string; message: any }) => {
            io.to(`conversation_${data.conversationId}`).emit("new_direct_message", data.message);
        });

        // 4. WebRTC Signaling (Video / Audio & Screen Sharing)
        socket.on("webrtc_offer", (data: { meetingId: string; targetUserId: string; sdp: any }) => {
            io.to(`user_${data.targetUserId}`).emit("webrtc_offer", {
                fromUserId: userId,
                sdp: data.sdp,
                meetingId: data.meetingId
            });
        });

        socket.on("webrtc_answer", (data: { meetingId: string; targetUserId: string; sdp: any }) => {
            io.to(`user_${data.targetUserId}`).emit("webrtc_answer", {
                fromUserId: userId,
                sdp: data.sdp,
                meetingId: data.meetingId
            });
        });

        socket.on("webrtc_ice_candidate", (data: { meetingId: string; targetUserId: string; candidate: any }) => {
            io.to(`user_${data.targetUserId}`).emit("webrtc_ice_candidate", {
                fromUserId: userId,
                candidate: data.candidate,
                meetingId: data.meetingId
            });
        });

        // 5. Interactive Classroom Real-time Events (Server-verified host controls)
        socket.on("raise_hand", (data: { meetingId: string; userName: string }) => {
            io.to(`meeting_${data.meetingId}`).emit("hand_raised", { userId, userName: data.userName });
        });

        socket.on("lower_hand", (data: { meetingId: string }) => {
            io.to(`meeting_${data.meetingId}`).emit("hand_lowered", { userId });
        });

        socket.on("mute_all_forced", async (data: { meetingId: string }) => {
            if (!data?.meetingId) return;
            const allowed = await isMeetingHostOrAdmin(data.meetingId, userCtx);
            if (!allowed) {
                socket.emit("host_action_error", {
                    errorCode: "TEAMS_NOT_MEETING_HOST",
                    message: "Chỉ chủ trì cuộc họp hoặc Admin mới được tắt mic toàn phòng.",
                });
                return;
            }
            socket.to(`meeting_${data.meetingId}`).emit("force_muted_by_host", {
                meetingId: data.meetingId,
                issuedBy: userId,
            });
        });

        socket.on(
            "host_control",
            async (data: {
                meetingId: string;
                action:
                    | "MUTE_ALL"
                    | "MUTE_USER"
                    | "KICK_USER"
                    | "LOCK_ROOM"
                    | "UNLOCK_ROOM"
                    | "ADMIT_LOBBY"
                    | "REJECT_LOBBY"
                    | "ASSIGN_BREAKOUT"
                    | "RECORDING_STATE";
                targetUserId?: string;
                payload?: any;
            }) => {
                if (!data?.meetingId || !data?.action) return;
                const allowed = await isMeetingHostOrAdmin(data.meetingId, userCtx);
                if (!allowed) {
                    socket.emit("host_action_error", {
                        errorCode: "TEAMS_NOT_MEETING_HOST",
                        message: "Chỉ chủ trì cuộc họp hoặc Admin mới được thực hiện điều khiển phòng.",
                    });
                    return;
                }

                const eventPayload = {
                    meetingId: data.meetingId,
                    action: data.action,
                    targetUserId: data.targetUserId ?? null,
                    payload: data.payload ?? null,
                    issuedBy: userId,
                    issuedAt: new Date().toISOString(),
                };

                if (
                    data.targetUserId &&
                    ["MUTE_USER", "KICK_USER", "ADMIT_LOBBY", "REJECT_LOBBY"].includes(data.action)
                ) {
                    io.to(`user_${data.targetUserId}`).emit("host_control_event", eventPayload);
                } else {
                    io.to(`meeting_${data.meetingId}`).emit("host_control_event", eventPayload);
                }
            }
        );

        socket.on("live_poll_started", async (data: { meetingId: string; poll: any }) => {
            if (!data?.meetingId) return;
            const allowed = await isMeetingHostOrAdmin(data.meetingId, userCtx);
            if (!allowed) {
                socket.emit("host_action_error", {
                    errorCode: "TEAMS_NOT_MEETING_HOST",
                    message: "Chỉ chủ trì cuộc họp mới được phát bình chọn trực tiếp.",
                });
                return;
            }
            io.to(`meeting_${data.meetingId}`).emit("new_live_poll", data.poll);
        });

        socket.on("whiteboard_draw", (data: { meetingId: string; stroke: any }) => {
            if (!data?.meetingId || isSpoofedHostControlStroke(data?.stroke)) {
                return;
            }
            socket.to(`meeting_${data.meetingId}`).emit("whiteboard_stroke", {
                ...data.stroke,
                fromUserId: userId,
            });
        });

        // 6. Handle Disconnect
        socket.on("disconnect", async () => {
            await prisma.user.update({
                where: { id: userId },
                data: { presenceStatus: "OFFLINE", lastSeenAt: new Date() }
            }).catch(() => {});

            socket.broadcast.emit("presence_change", { userId, status: "OFFLINE" });
        });
    });
};
