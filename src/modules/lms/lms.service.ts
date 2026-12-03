import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";
import { SAFE_USER_SELECT } from "../../utils/prisma-select.ts";
import { getMaxUploadFileSizeMb } from "../../config/upload.ts";

// =============================================================================
// 1. KHÔNG GIAN KHÓA HỌC & HỌC LIỆU (COURSE CONTENT & MATERIALS)
// =============================================================================

const mapMaterialsWithStatus = (materials: any[]) => {
    let totalMaterials = 0;
    let completedMaterials = 0;

    const mapped = materials.map((mat: any) => {
        totalMaterials++;
        const studentProgress = mat.progresses?.[0];
        const isCompleted = studentProgress?.isCompleted ?? false;
        if (isCompleted) completedMaterials++;

        let isLocked = false;
        let lockReason: string | null = null;

        if (mat.unlockAt && new Date() < new Date(mat.unlockAt)) {
            isLocked = true;
            lockReason = `Mở khóa vào lúc ${new Date(mat.unlockAt).toLocaleString("vi-VN")}`;
        }

        return {
            id: mat.id,
            moduleId: mat.moduleId,
            title: mat.title,
            type: mat.type,
            url: isLocked ? null : mat.url,
            description: mat.description,
            unlockAt: mat.unlockAt,
            createdAt: mat.createdAt,
            updatedAt: mat.updatedAt,
            isLocked,
            lockReason,
            isCompleted,
            progressPercent: studentProgress?.progressPercent ?? 0,
        };
    });

    return { mapped, totalMaterials, completedMaterials };
};

const mapModulesWithProgress = (lmsmodules: any[]) => {
    let totalMaterials = 0;
    let completedMaterials = 0;

    const modulesWithAccess = lmsmodules.map((mod: any) => {
        const res = mapMaterialsWithStatus(mod.materials || []);
        totalMaterials += res.totalMaterials;
        completedMaterials += res.completedMaterials;
        return {
            ...mod,
            materials: res.mapped,
        };
    });

    const overallProgress =
        totalMaterials > 0 ? Math.round((completedMaterials / totalMaterials) * 100) : 0;

    return { modulesWithAccess, overallProgress };
};

export const getCourseSpace = async (classId: string, studentId?: string) => {
    const classRecord = await prisma.class.findUnique({
        where: { id: classId },
        include: {
            course: true,
            teacher: { include: { user: { select: SAFE_USER_SELECT } } },
            lmsmodules: {
                include: {
                    materials: {
                        include: studentId ? {
                            progresses: {
                                where: { studentId }
                            }
                        } : undefined,
                        orderBy: { createdAt: 'asc' }
                    }
                },
                orderBy: { order: 'asc' }
            }
        }
    });

    if (!classRecord) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const { modulesWithAccess, overallProgress } = mapModulesWithProgress(classRecord.lmsmodules);

    return {
        classId: classRecord.id,
        classCode: classRecord.code,
        courseName: classRecord.course.name,
        courseCode: classRecord.course.code,
        credits: classRecord.course.credits,
        syllabus: classRecord.syllabus,
        teacher: classRecord.teacher ? {
            name: classRecord.teacher.user.profile?.fullName,
            email: classRecord.teacher.user.email,
            phone: classRecord.teacher.user.profile?.phone
        } : null,
        studentOverallProgress: studentId ? overallProgress : undefined,
        modules: modulesWithAccess
    };
};

export const getModulesByClass = async (classId: string, studentId?: string) => {
    const cls = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const modules = await prisma.lMSModule.findMany({
        where: { classId },
        include: {
            materials: {
                include: studentId
                    ? { progresses: { where: { studentId } } }
                    : undefined,
                orderBy: { createdAt: "asc" },
            },
        },
        orderBy: [{ order: "asc" }, { week: "asc" }],
    });

    return mapModulesWithProgress(modules).modulesWithAccess;
};

export const getMaterialsByModule = async (moduleId: string, studentId?: string) => {
    const mod = await prisma.lMSModule.findUnique({
        where: { id: moduleId },
        include: {
            materials: {
                include: studentId
                    ? { progresses: { where: { studentId } } }
                    : undefined,
                orderBy: { createdAt: "asc" },
            },
        },
    });
    if (!mod) throw new AppError(404, "MODULE_NOT_FOUND", "Không tìm thấy chương học.");

    return mapMaterialsWithStatus(mod.materials).mapped;
};

export const updateSyllabus = async (classId: string, syllabusData: any) => {
    return prisma.class.update({
        where: { id: classId },
        data: { syllabus: syllabusData }
    });
};

export const createModule = async (data: { classId: string; title: string; week?: number; order?: number }) => {
    const cls = await prisma.class.findUnique({ where: { id: data.classId }, select: { id: true } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    let resolvedOrder = data.order;
    if (resolvedOrder === undefined) {
        const agg = await prisma.lMSModule.aggregate({
            where: { classId: data.classId },
            _max: { order: true },
        });
        resolvedOrder = (agg._max.order ?? 0) + 1;
    }

    return prisma.lMSModule.create({
        data: {
            classId: data.classId,
            title: data.title,
            week: data.week ?? resolvedOrder,
            order: resolvedOrder,
        },
        include: { materials: true },
    });
};

export const updateModule = async (moduleId: string, data: any) => {
    return prisma.lMSModule.update({
        where: { id: moduleId },
        data
    });
};

export const deleteModule = async (moduleId: string) => {
    return prisma.$transaction(async (tx) => {
        const materials = await tx.lMSMaterial.findMany({
            where: { moduleId },
            select: { id: true },
        });
        const materialIds = materials.map((m) => m.id);
        if (materialIds.length > 0) {
            await tx.materialProgress.deleteMany({
                where: { materialId: { in: materialIds } },
            });
            await tx.lMSMaterial.deleteMany({
                where: { id: { in: materialIds } },
            });
        }
        await tx.forumThread.updateMany({
            where: { moduleId },
            data: { moduleId: null },
        });
        return tx.lMSModule.delete({ where: { id: moduleId } });
    });
};

export const addMaterialToModule = async (moduleId: string, data: any) => {
    return prisma.lMSMaterial.create({
        data: {
            moduleId,
            ...data
        }
    });
};

export const updateMaterial = async (materialId: string, data: any) => {
    return prisma.lMSMaterial.update({
        where: { id: materialId },
        data
    });
};

export const deleteMaterial = async (materialId: string) => {
    return prisma.$transaction(async (tx) => {
        await tx.materialProgress.deleteMany({ where: { materialId } });
        return tx.lMSMaterial.delete({ where: { id: materialId } });
    });
};

export const updateMaterialProgress = async (materialId: string, studentId: string, data: { isCompleted?: boolean; progressPercent?: number }) => {
    const isCompleted = data.isCompleted ?? ((data.progressPercent ?? 0) >= 100);

    const progress = await prisma.materialProgress.upsert({
        where: { materialId_studentId: { materialId, studentId } },
        update: {
            isCompleted,
            progressPercent: data.progressPercent ?? (isCompleted ? 100 : 0),
            completedAt: isCompleted ? new Date() : null
        },
        create: {
            materialId,
            studentId,
            isCompleted,
            progressPercent: data.progressPercent ?? (isCompleted ? 100 : 0),
            completedAt: isCompleted ? new Date() : null
        }
    });

    return progress;
};

// =============================================================================
// 2. QUẢN LÝ BÀI TẬP TỰ LUẬN, THỰC HÀNH & ĐỒ ÁN (ASSIGNMENTS & PROJECTS)
// =============================================================================

export const createAssignment = async (data: any) => {
    return prisma.assignment.create({ data });
};

export const updateAssignment = async (assignmentId: string, data: any) => {
    return prisma.assignment.update({
        where: { id: assignmentId },
        data
    });
};

export const deleteAssignment = async (assignmentId: string) => {
    return prisma.$transaction(async (tx) => {
        await tx.assignmentSubmission.deleteMany({ where: { assignmentId } });
        return tx.assignment.delete({ where: { id: assignmentId } });
    });
};

export const getAssignmentsByClass = async (classId: string, studentId?: string) => {
    const assignments = await prisma.assignment.findMany({
        where: { classId },
        include: {
            _count: { select: { submissions: true } },
            submissions: studentId ? {
                where: { studentId },
                orderBy: { version: 'desc' },
                take: 1
            } : false
        },
        orderBy: { deadline: 'asc' }
    });

    const maxUploadMb = getMaxUploadFileSizeMb();

    return assignments.map((a: any) => {
        const mySubmission = a.submissions?.[0] || null;
        return {
            id: a.id,
            title: a.title,
            description: a.description,
            openDate: a.openDate,
            deadline: a.deadline,
            cutOffDate: a.cutOffDate,
            allowLate: a.allowLate,
            isGroup: a.isGroup,
            submissionType: a.submissionType,
            maxFileSizeMb: Math.min(a.maxFileSizeMb ?? maxUploadMb, maxUploadMb),
            configuredMaxFileSizeMb: a.maxFileSizeMb,
            serverMaxFileSizeMb: maxUploadMb,
            allowedFileTypes: a.allowedFileTypes,
            totalSubmissions: a._count.submissions,
            mySubmission: mySubmission ? {
                id: mySubmission.id,
                fileUrl: mySubmission.fileUrl,
                onlineText: mySubmission.onlineText,
                linkUrl: mySubmission.linkUrl,
                score: mySubmission.score,
                feedback: mySubmission.feedback,
                isLate: mySubmission.isLate,
                submittedAt: mySubmission.submittedAt,
                version: mySubmission.version
            } : null
        };
    });
};

export const getAssignmentDetail = async (assignmentId: string, studentId?: string) => {
    const assignment = await prisma.assignment.findUnique({
        where: { id: assignmentId },
        include: {
            class: { select: { id: true, code: true } },
            submissions: studentId ? {
                where: { studentId },
                orderBy: { version: 'desc' }
            } : false
        }
    });

    if (!assignment) throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Không tìm thấy bài tập.");
    const maxUploadMb = getMaxUploadFileSizeMb();
    return {
        ...assignment,
        maxFileSizeMb: Math.min(assignment.maxFileSizeMb ?? maxUploadMb, maxUploadMb),
        configuredMaxFileSizeMb: assignment.maxFileSizeMb,
        serverMaxFileSizeMb: maxUploadMb,
    };
};

export const createAssignmentGroup = async (classId: string, name: string, studentIds?: string[]) => {
    return prisma.assignmentGroup.create({
        data: {
            classId,
            name,
            members: studentIds && studentIds.length > 0 ? {
                create: studentIds.map((sId, index) => ({
                    studentId: sId,
                    isLeader: index === 0
                }))
            } : undefined
        },
        include: { members: { include: { student: { include: { user: { select: SAFE_USER_SELECT } } } } } }
    });
};

export const autoSplitAssignmentGroups = async (classId: string, groupSize: number = 4, prefix: string = "Nhóm") => {
    const enrollments = await prisma.classStudent.findMany({
        where: { classId, registrationStatus: "ENROLLED" },
        include: { student: true }
    });

    if (enrollments.length === 0) throw new Error("No enrolled students to form groups");

    // Shuffle students randomly
    const shuffled = [...enrollments].sort(() => 0.5 - Math.random());
    const groupsCreated = [];

    let groupCounter = 1;
    for (let i = 0; i < shuffled.length; i += groupSize) {
        const chunk = shuffled.slice(i, i + groupSize);
        const group = await prisma.assignmentGroup.create({
            data: {
                classId,
                name: `${prefix} ${groupCounter}`,
                members: {
                    create: chunk.map((c, idx) => ({
                        studentId: c.studentId,
                        isLeader: idx === 0
                    }))
                }
            },
            include: { members: true }
        });
        groupsCreated.push(group);
        groupCounter++;
    }

    return groupsCreated;
};

export const getAssignmentGroups = async (classId: string) => {
    return prisma.assignmentGroup.findMany({
        where: { classId },
        include: {
            members: {
                include: {
                    student: {
                        include: { user: { select: SAFE_USER_SELECT } }
                    }
                }
            }
        }
    });
};

export const joinAssignmentGroup = async (groupId: string, studentId: string) => {
    const group = await prisma.assignmentGroup.findUnique({
        where: { id: groupId },
        include: { members: true }
    });
    if (!group) throw new Error("Group not found");

    // Check if student already in a group in this class
    const existing = await prisma.assignmentGroupMember.findFirst({
        where: {
            studentId,
            group: { classId: group.classId }
        }
    });
    if (existing) throw new Error("Student is already in a group for this class");

    return prisma.assignmentGroupMember.create({
        data: {
            groupId,
            studentId,
            isLeader: group.members.length === 0
        }
    });
};

export const submitAssignment = async (assignmentId: string, studentId: string, data: any) => {
    const assignment = await prisma.assignment.findUnique({
        where: { id: assignmentId }
    });
    if (!assignment) throw new Error("Assignment not found");

    const now = new Date();

    if (assignment.openDate && now < new Date(assignment.openDate)) {
        throw new Error("Chưa đến thời gian mở nộp bài");
    }

    if (assignment.cutOffDate && now > new Date(assignment.cutOffDate)) {
        throw new Error("Cổng nộp bài đã bị khóa hoàn toàn (Hạn chót trễ đã qua)");
    }

    const isLate = now > new Date(assignment.deadline);
    if (isLate && !assignment.allowLate && !assignment.cutOffDate) {
        throw new Error("Đã quá hạn nộp bài và bài tập không cho phép nộp muộn");
    }

    // Check group submission
    let groupId: string | null = null;
    if (assignment.isGroup) {
        const membership = await prisma.assignmentGroupMember.findFirst({
            where: {
                studentId,
                group: { classId: assignment.classId }
            }
        });
        if (membership) {
            groupId = membership.groupId;
        }
    }

    // Check previous submissions to increment version
    const prevSubmission = await prisma.assignmentSubmission.findFirst({
        where: { assignmentId, studentId },
        orderBy: { version: 'desc' }
    });
    const version = prevSubmission ? prevSubmission.version + 1 : 1;

    return prisma.assignmentSubmission.create({
        data: {
            assignmentId,
            studentId,
            groupId,
            fileUrl: data.fileUrl || "",
            onlineText: data.onlineText,
            linkUrl: data.linkUrl,
            submissionType: data.submissionType || "FILE",
            version,
            isLate,
            comments: data.comments
        }
    });
};

export const getSubmissionsByAssignment = async (
    assignmentId: string,
    user?: { role: string; studentId?: string }
) => {
    const where: any = { assignmentId };
    if (user?.role === "STUDENT") {
        if (!user.studentId) return [];
        const memberships = await prisma.assignmentGroupMember.findMany({
            where: { studentId: user.studentId },
            select: { groupId: true },
        });
        const groupIds = memberships.map((m) => m.groupId);
        where.OR = [
            { studentId: user.studentId },
            ...(groupIds.length > 0 ? [{ groupId: { in: groupIds } }] : []),
        ];
    }

    return prisma.assignmentSubmission.findMany({
        where,
        include: {
            student: { include: { user: { select: SAFE_USER_SELECT } } },
            group: { include: { members: { include: { student: { include: { user: { select: SAFE_USER_SELECT } } } } } } }
        },
        orderBy: { submittedAt: 'desc' }
    });
};

export const gradeAssignmentSubmission = async (submissionId: string, data: any) => {
    const submission = await prisma.assignmentSubmission.findUnique({
        where: { id: submissionId },
        include: { group: { include: { members: true } } }
    });
    if (!submission) throw new Error("Submission not found");

    // Grade this submission
    const graded = await prisma.assignmentSubmission.update({
        where: { id: submissionId },
        data: {
            score: data.score,
            feedback: data.feedback,
            annotations: data.annotations,
            rubricScores: data.rubricScores,
            comments: data.comments
        }
    });

    // If group submission, also replicate score for other group members' submissions if needed
    if (submission.groupId && submission.group) {
        for (const member of submission.group.members) {
            if (member.studentId !== submission.studentId) {
                await prisma.assignmentSubmission.upsert({
                    where: { id: `${submission.id}_${member.studentId}` }, // or by matching records
                    update: {
                        score: data.score,
                        feedback: data.feedback
                    },
                    create: {
                        id: `${submission.id}_${member.studentId}`,
                        assignmentId: submission.assignmentId,
                        studentId: member.studentId,
                        groupId: submission.groupId,
                        fileUrl: submission.fileUrl,
                        onlineText: submission.onlineText,
                        linkUrl: submission.linkUrl,
                        submissionType: submission.submissionType,
                        version: submission.version,
                        isLate: submission.isLate,
                        score: data.score,
                        feedback: data.feedback,
                        annotations: data.annotations,
                        rubricScores: data.rubricScores
                    }
                }).catch(() => {});
            }
        }
    }

    return graded;
};

// =============================================================================
// 3. HỆ THỐNG KHẢO THÍ & THI TRỰC TUYẾN (QUIZZES & ONLINE EXAMS)
// =============================================================================

export const createQuestion = async (data: any) => {
    return prisma.questionBank.create({ data });
};

export const getQuestionsByCourse = async (courseId: string, filter?: { chapter?: string; difficulty?: any; lmsType?: any }) => {
    return prisma.questionBank.findMany({
        where: {
            courseId,
            chapter: filter?.chapter,
            difficulty: filter?.difficulty,
            lmsType: filter?.lmsType
        },
        orderBy: { createdAt: 'desc' }
    });
};

export const updateQuestion = async (questionId: string, data: any) => {
    const existing = await prisma.questionBank.findUnique({ where: { id: questionId } });
    if (!existing) throw new AppError(404, "QUESTION_NOT_FOUND", "Không tìm thấy câu hỏi trong ngân hàng.");
    return prisma.questionBank.update({
        where: { id: questionId },
        data,
    });
};

export const deleteQuestion = async (questionId: string) => {
    const existing = await prisma.questionBank.findUnique({ where: { id: questionId } });
    if (!existing) throw new AppError(404, "QUESTION_NOT_FOUND", "Không tìm thấy câu hỏi trong ngân hàng.");

    return prisma.$transaction(async (tx) => {
        await tx.quizQuestion.deleteMany({ where: { questionBankId: questionId } });
        await tx.questionBank.delete({ where: { id: questionId } });
        return { deletedId: questionId };
    });
};

export const createQuiz = async (data: any) => {
    const { questionIds, questionMatrix, ...quizData } = data;

    return prisma.$transaction(async (tx) => {
        const quiz = await tx.quiz.create({
            data: {
                ...quizData,
                questionMatrix
            }
        });

        // 1. If manual questions provided
        if (questionIds && questionIds.length > 0) {
            await tx.quizQuestion.createMany({
                data: questionIds.map((qId: string, idx: number) => ({
                    quizId: quiz.id,
                    questionBankId: qId,
                    points: 1.0,
                    order: idx + 1
                }))
            });
        }
        // 2. If questionMatrix provided (auto pick from question bank)
        else if (questionMatrix && questionMatrix.difficulty) {
            const classObj = await tx.class.findUnique({ where: { id: quiz.classId } });
            if (classObj) {
                let currentOrder = 1;
                for (const [diff, count] of Object.entries(questionMatrix.difficulty as Record<string, number>)) {
                    const pickedQuestions = await tx.questionBank.findMany({
                        where: {
                            courseId: classObj.courseId,
                            difficulty: diff as any
                        },
                        take: count
                    });

                    for (const q of pickedQuestions) {
                        await tx.quizQuestion.create({
                            data: {
                                quizId: quiz.id,
                                questionBankId: q.id,
                                points: 1.0,
                                order: currentOrder++
                            }
                        });
                    }
                }
            }
        }

        return quiz;
    });
};

export const updateQuiz = async (quizId: string, data: any) => {
    const existing = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!existing) throw new AppError(404, "QUIZ_NOT_FOUND", "Không tìm thấy bài kiểm tra / đề thi.");

    const { questionIds, questionMatrix, ...rest } = data;
    const updatePayload: any = { ...rest };
    if (rest.openTime) updatePayload.openTime = new Date(rest.openTime);
    if (rest.closeTime) updatePayload.closeTime = new Date(rest.closeTime);
    if (questionMatrix !== undefined) updatePayload.questionMatrix = questionMatrix;

    return prisma.$transaction(async (tx) => {
        const updated = await tx.quiz.update({
            where: { id: quizId },
            data: updatePayload,
        });

        if (Array.isArray(questionIds)) {
            await tx.quizQuestion.deleteMany({ where: { quizId } });
            if (questionIds.length > 0) {
                await tx.quizQuestion.createMany({
                    data: questionIds.map((qId: string, idx: number) => ({
                        quizId,
                        questionBankId: qId,
                        points: 1.0,
                        order: idx + 1,
                    })),
                });
            }
        }

        return updated;
    });
};

export const deleteQuiz = async (quizId: string) => {
    const existing = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!existing) throw new AppError(404, "QUIZ_NOT_FOUND", "Không tìm thấy bài kiểm tra / đề thi.");

    return prisma.$transaction(async (tx) => {
        await tx.quizAttempt.deleteMany({ where: { quizId } });
        await tx.quizQuestion.deleteMany({ where: { quizId } });
        await tx.quiz.delete({ where: { id: quizId } });
        return { deletedId: quizId };
    });
};

export const getQuizzesByClass = async (classId: string, studentId?: string) => {
    const quizzes = await prisma.quiz.findMany({
        where: { classId },
        include: {
            _count: { select: { questions: true } },
            attempts: studentId ? {
                where: { studentId },
                orderBy: { score: 'desc' }
            } : false
        },
        orderBy: { openTime: 'asc' }
    });

    return quizzes.map((q: any) => {
        const myAttempts = q.attempts || [];
        const highestScore = myAttempts.length > 0 ? myAttempts[0].score : null;
        return {
            id: q.id,
            title: q.title,
            description: q.description,
            openTime: q.openTime,
            closeTime: q.closeTime,
            durationMinutes: q.durationMinutes,
            hasPassword: !!q.password,
            maxAttempts: q.maxAttempts,
            totalQuestions: q._count.questions,
            attemptsUsed: myAttempts.length,
            highestScore,
            passingScore: q.passingScore
        };
    });
};

export const startQuizAttempt = async (quizId: string, studentId: string, password?: string, clientIp?: string) => {
    const quiz = await prisma.quiz.findUnique({
        where: { id: quizId },
        include: {
            questions: {
                include: { questionBank: true },
                orderBy: { order: 'asc' }
            }
        }
    });

    if (!quiz) throw new AppError(404, "QUIZ_NOT_FOUND", "Không tìm thấy bài kiểm tra.");

    const now = new Date();
    if (now < new Date(quiz.openTime)) {
        throw new AppError(400, "QUIZ_NOT_OPEN", "Chưa đến giờ mở đề kiểm tra.");
    }
    if (now > new Date(quiz.closeTime)) {
        throw new AppError(400, "QUIZ_CLOSED", "Đợt kiểm tra đã kết thúc.");
    }

    if (quiz.password && quiz.password !== password) {
        throw new AppError(403, "QUIZ_PASSWORD_INVALID", "Mật khẩu bài kiểm tra không chính xác.");
    }

    if (quiz.ipRange && clientIp && !clientIp.startsWith(quiz.ipRange)) {
        throw new AppError(
            403,
            "QUIZ_IP_NOT_ALLOWED",
            `IP của bạn (${clientIp}) không nằm trong dải IP cho phép phòng thi (${quiz.ipRange}).`
        );
    }

    const existingAttempts = await prisma.quizAttempt.findMany({
        where: { quizId, studentId }
    });

    if (existingAttempts.length >= quiz.maxAttempts) {
        throw new AppError(
            409,
            "QUIZ_MAX_ATTEMPTS_REACHED",
            `Bạn đã đạt giới hạn tối đa ${quiz.maxAttempts} lần làm bài.`
        );
    }

    // Shuffle questions if required
    let questions = [...quiz.questions];
    if (quiz.shuffleQuestions) {
        questions = questions.sort(() => 0.5 - Math.random());
    }

    const attemptNumber = existingAttempts.length + 1;

    // Create attempt
    const attempt = await prisma.quizAttempt.create({
        data: {
            quizId,
            studentId,
            attemptNumber,
            clientIp,
            status: "IN_PROGRESS",
            questionOrder: questions.map(q => q.questionBankId)
        }
    });

    // Strip answers for client presentation
    const safeQuestions = questions.map(q => {
        let options = q.questionBank.options as any;
        if (quiz.shuffleOptions && Array.isArray(options)) {
            options = [...options].sort(() => 0.5 - Math.random());
        }

        return {
            id: q.questionBankId,
            points: q.points,
            title: q.questionBank.title,
            content: q.questionBank.content,
            lmsType: q.questionBank.lmsType,
            options,
            codeLanguage: q.questionBank.codeLanguage
        };
    });

    const expiresAt = new Date(attempt.startTime.getTime() + quiz.durationMinutes * 60000);
    return {
        attemptId: attempt.id,
        quizId: quiz.id,
        durationMinutes: quiz.durationMinutes,
        startedAt: attempt.startTime,
        expiresAt,
        startTime: attempt.startTime,
        endTime: expiresAt,
        questions: safeQuestions
    };
};

export const saveQuizAnswer = async (attemptId: string, studentId: string, questionBankId: string, studentAnswer: any) => {
    const attempt = await prisma.quizAttempt.findUnique({
        where: { id: attemptId },
        include: { quiz: true }
    });
    if (!attempt) throw new AppError(404, "ATTEMPT_NOT_FOUND", "Không tìm thấy lượt làm bài.");
    if (attempt.studentId !== studentId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền sửa lượt làm bài của sinh viên khác.");
    }
    if (attempt.status !== "IN_PROGRESS") {
        throw new AppError(409, "QUIZ_ATTEMPT_ALREADY_SUBMITTED", "Lượt làm bài đã nộp hoặc đã đóng.");
    }

    // Check timer
    const maxEndTime = new Date(attempt.startTime.getTime() + (attempt.quiz.durationMinutes + 1) * 60000);
    if (new Date() > maxEndTime) {
        throw new AppError(409, "QUIZ_ATTEMPT_ALREADY_SUBMITTED", "Hết thời gian làm bài.");
    }

    return prisma.quizAttemptAnswer.upsert({
        where: { attemptId_questionBankId: { attemptId, questionBankId } },
        update: { studentAnswer },
        create: {
            attemptId,
            questionBankId,
            studentAnswer
        }
    });
};

export const logCheatingEvent = async (attemptId: string, studentId: string, event: string, details?: string) => {
    const attempt = await prisma.quizAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt || attempt.studentId !== studentId) return;

    const currentLogs = (attempt.cheatingLogs as any[]) || [];
    currentLogs.push({
        event,
        details,
        timestamp: new Date().toISOString()
    });

    return prisma.quizAttempt.update({
        where: { id: attemptId },
        data: {
            tabSwitchCount: { increment: 1 },
            cheatingLogs: currentLogs
        }
    });
};

export const submitQuizAttempt = async (attemptId: string, studentId: string) => {
    const attempt = await prisma.quizAttempt.findUnique({
        where: { id: attemptId },
        include: {
            quiz: {
                include: {
                    questions: { include: { questionBank: true } }
                }
            },
            answers: true
        }
    });

    if (!attempt) throw new AppError(404, "ATTEMPT_NOT_FOUND", "Không tìm thấy lượt làm bài.");
    if (attempt.studentId !== studentId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền nộp bài của sinh viên khác.");
    }
    if (attempt.status !== "IN_PROGRESS") {
        throw new AppError(409, "QUIZ_ATTEMPT_ALREADY_SUBMITTED", "Bài kiểm tra này đã được nộp trước đó.");
    }

    let totalScore = 0;
    let correctCount = 0;
    const answerMap = new Map((attempt.answers as any[]).map((a: any) => [a.questionBankId, a]));
    const questionResults: {
        questionBankId: string;
        title: string;
        content: string;
        studentAnswer: any;
        correctAnswer: string | undefined;
        isCorrect: boolean;
        earnedPoints: number;
        maxPoints: number;
    }[] = [];

    for (const q of (attempt.quiz.questions as any[])) {
        const studentAns: any = answerMap.get(q.questionBankId);
        const correctAns = q.questionBank.answer?.trim();
        let isCorrect = false;
        let parsedStudentAnswer: any = null;

        if (studentAns && studentAns.studentAnswer !== undefined && studentAns.studentAnswer !== null) {
            parsedStudentAnswer = studentAns.studentAnswer;
            const rawAns = typeof studentAns.studentAnswer === 'string'
                ? studentAns.studentAnswer.trim()
                : JSON.stringify(studentAns.studentAnswer);

            // Basic auto-grading
            if (rawAns.toLowerCase() === correctAns?.toLowerCase()) {
                isCorrect = true;
                correctCount++;
                totalScore += q.points;
            }

            await prisma.quizAttemptAnswer.update({
                where: { id: studentAns.id },
                data: {
                    isCorrect,
                    score: isCorrect ? q.points : 0
                }
            });
        }

        questionResults.push({
            questionBankId: q.questionBankId,
            title: q.questionBank.title,
            content: q.questionBank.content,
            studentAnswer: parsedStudentAnswer,
            correctAnswer: correctAns,
            isCorrect,
            earnedPoints: isCorrect ? q.points : 0,
            maxPoints: q.points,
        });
    }

    // Convert to 10-point scale
    const totalPointsPossible = (attempt.quiz.questions as any[]).reduce((sum: number, q: any) => sum + q.points, 0);
    const scaledScore = totalPointsPossible > 0
        ? Math.round(((totalScore / totalPointsPossible) * 10) * 10) / 10
        : totalScore;

    const updatedAttempt = await prisma.quizAttempt.update({
        where: { id: attemptId },
        data: {
            score: scaledScore,
            status: "SUBMITTED",
            submittedAt: new Date()
        }
    });

    return {
        ...updatedAttempt,
        correctCount,
        totalQuestions: (attempt.quiz.questions as any[]).length,
        totalPoints: totalScore,
        maxPoints: totalPointsPossible,
        questionResults,
    };
};

export const getQuizMonitoring = async (quizId: string) => {
    return prisma.quizAttempt.findMany({
        where: { quizId },
        include: {
            student: { include: { user: { select: SAFE_USER_SELECT } } }
        },
        orderBy: { startTime: 'desc' }
    });
};

export const reopenQuizAttempt = async (quizId: string, studentId: string, reason: string) => {
    // Delete student's latest attempt or allow another attempt
    const latestAttempt = await prisma.quizAttempt.findFirst({
        where: { quizId, studentId },
        orderBy: { attemptNumber: 'desc' }
    });

    if (latestAttempt) {
        await prisma.quizAttempt.delete({ where: { id: latestAttempt.id } });
    }

    return { message: "Reopened quiz attempt for student", reason };
};

// =============================================================================
// 4. DIỄN ĐÀN THẢO LUẬN & LỚP HỌC ẢO (DISCUSSIONS & VIRTUAL CLASSROOM)
// =============================================================================

export const createForumThread = async (classId: string, authorId: string, data: any) => {
    return prisma.forumThread.create({
        data: {
            classId,
            authorId,
            moduleId: data.moduleId,
            title: data.title,
            content: data.content,
            attachments: data.attachments
        }
    });
};

export const getForumThreads = async (classId: string) => {
    return prisma.forumThread.findMany({
        where: { classId },
        include: {
            author: { select: { id: true, email: true, profile: { select: { fullName: true, avatarUrl: true } } } },
            _count: { select: { comments: true } }
        },
        orderBy: [
            { isPinned: 'desc' },
            { upvotes: 'desc' },
            { createdAt: 'desc' }
        ]
    });
};

export const getForumThreadDetail = async (threadId: string) => {
    return prisma.forumThread.findUnique({
        where: { id: threadId },
        include: {
            author: { select: { id: true, email: true, profile: { select: { fullName: true, avatarUrl: true } } } },
            comments: {
                include: {
                    author: { select: { id: true, email: true, profile: { select: { fullName: true, avatarUrl: true } } } },
                    replies: {
                        include: {
                            author: { select: { id: true, email: true, profile: { select: { fullName: true, avatarUrl: true } } } }
                        }
                    }
                },
                where: { parentId: null },
                orderBy: [
                    { isCorrectAnswer: 'desc' },
                    { upvotes: 'desc' },
                    { createdAt: 'asc' }
                ]
            }
        }
    });
};

export const createForumComment = async (threadId: string, authorId: string, data: any) => {
    return prisma.forumComment.create({
        data: {
            threadId,
            authorId,
            content: data.content,
            attachments: data.attachments,
            parentId: data.parentId
        }
    });
};

export const voteForum = async (userId: string, threadId?: string, commentId?: string, vote: number = 1) => {
    if (!threadId && !commentId) {
        throw new AppError(400, "VALIDATION_ERROR", "Cần truyền threadId hoặc commentId để bình chọn.");
    }

    return prisma.$transaction(async (tx) => {
        if (threadId) {
            const thread = await tx.forumThread.findUnique({ where: { id: threadId }, select: { id: true } });
            if (!thread) {
                throw new AppError(404, "THREAD_NOT_FOUND", "Không tìm thấy bài thảo luận.");
            }

            const existingVote = await tx.forumVote.findFirst({
                where: { userId, threadId, commentId: null },
            });

            if (existingVote) {
                if (vote === 0) {
                    await tx.forumVote.delete({ where: { id: existingVote.id } });
                } else {
                    await tx.forumVote.update({ where: { id: existingVote.id }, data: { vote } });
                }
            } else if (vote !== 0) {
                await tx.forumVote.create({
                    data: { userId, threadId, commentId: null, vote },
                });
            }

            const agg = await tx.forumVote.aggregate({
                where: { threadId, commentId: null },
                _sum: { vote: true },
            });
            const upvotes = agg._sum.vote || 0;
            await tx.forumThread.update({
                where: { id: threadId },
                data: { upvotes },
            });
            return {
                message: "Đã ghi nhận bình chọn",
                data: { threadId, commentId: null, vote, upvotes },
            };
        }

        if (commentId) {
            const comment = await tx.forumComment.findUnique({ where: { id: commentId }, select: { id: true } });
            if (!comment) {
                throw new AppError(404, "COMMENT_NOT_FOUND", "Không tìm thấy bình luận.");
            }

            const existingVote = await tx.forumVote.findFirst({
                where: { userId, commentId, threadId: null },
            });

            if (existingVote) {
                if (vote === 0) {
                    await tx.forumVote.delete({ where: { id: existingVote.id } });
                } else {
                    await tx.forumVote.update({ where: { id: existingVote.id }, data: { vote } });
                }
            } else if (vote !== 0) {
                await tx.forumVote.create({
                    data: { userId, threadId: null, commentId, vote },
                });
            }

            const agg = await tx.forumVote.aggregate({
                where: { commentId, threadId: null },
                _sum: { vote: true },
            });
            const upvotes = agg._sum.vote || 0;
            await tx.forumComment.update({
                where: { id: commentId },
                data: { upvotes },
            });
            return {
                message: "Đã ghi nhận bình chọn",
                data: { threadId: null, commentId, vote, upvotes },
            };
        }

        return { message: "Vote recorded" };
    });
};

export const pinForumThread = async (threadId: string, isPinned: boolean) => {
    return prisma.forumThread.update({
        where: { id: threadId },
        data: { isPinned }
    });
};

export const markCommentResolved = async (commentId: string, isCorrectAnswer: boolean) => {
    const comment = await prisma.forumComment.update({
        where: { id: commentId },
        data: { isCorrectAnswer }
    });

    if (isCorrectAnswer) {
        await prisma.forumThread.update({
            where: { id: comment.threadId },
            data: { isResolved: true }
        });
    }

    return comment;
};

export const createVirtualClassroom = async (data: any) => {
    return prisma.virtualClassroom.create({ data });
};

export const getVirtualClassrooms = async (classId: string) => {
    return prisma.virtualClassroom.findMany({
        where: { classId },
        orderBy: { startTime: 'desc' }
    });
};

export const updateClassroomRecordings = async (
    classroomIdOrMeetingId: string,
    payload: { recordings?: any[]; recordingUrl?: string; title?: string; duration?: string } | any[]
) => {
    const classroom = await prisma.virtualClassroom.findFirst({
        where: {
            OR: [
                { id: classroomIdOrMeetingId },
                { teamMeetingId: classroomIdOrMeetingId },
            ],
        },
    });
    if (!classroom) {
        throw new AppError(404, "CLASSROOM_NOT_FOUND", "Không tìm thấy phòng học trực tuyến.");
    }

    let nextRecordings: any[];
    if (Array.isArray(payload)) {
        nextRecordings = payload;
    } else if (Array.isArray(payload.recordings)) {
        nextRecordings = payload.recordings;
    } else if (payload.recordingUrl) {
        const current = Array.isArray(classroom.recordings) ? (classroom.recordings as any[]) : [];
        nextRecordings = [
            ...current,
            {
                title: payload.title || `Ghi hình: ${classroom.title}`,
                url: payload.recordingUrl,
                duration: payload.duration,
                addedAt: new Date().toISOString(),
            },
        ];
    } else {
        throw new AppError(400, "VALIDATION_ERROR", "Cần truyền danh sách recordings hoặc recordingUrl.");
    }

    return prisma.virtualClassroom.update({
        where: { id: classroom.id },
        data: { recordings: nextRecordings },
    });
};

// =============================================================================
// 5. SỔ ĐIỂM QUÁ TRÌNH & PHÂN TÍCH HỌC TẬP (GRADEBOOK & LEARNING ANALYTICS)
// =============================================================================

export const updateGradeWeights = async (classId: string, data: any) => {
    return prisma.gradeWeightConfig.upsert({
        where: { classId },
        update: data,
        create: {
            classId,
            ...data
        }
    });
};

export const getGradeWeights = async (classId: string) => {
    const [config, cls] = await Promise.all([
        prisma.gradeWeightConfig.findUnique({ where: { classId } }),
        prisma.class.findUnique({
            where: { id: classId },
            select: { processWeight: true, midtermWeight: true, finalWeight: true },
        }),
    ]);

    if (config) {
        return {
            ...config,
            erpProcessWeight: cls?.processWeight ?? 20,
            erpMidtermWeight: cls?.midtermWeight ?? 30,
            erpFinalWeight: cls?.finalWeight ?? 50,
            isDefault: false,
        };
    }

    return {
        id: null,
        classId,
        quizWeight: 0.3,
        assignmentWeight: 0.4,
        midtermWeight: 0.3,
        finalWeight: 0,
        rubricRules: null,
        isLocked: false,
        erpProcessWeight: cls?.processWeight ?? 20,
        erpMidtermWeight: cls?.midtermWeight ?? 30,
        erpFinalWeight: cls?.finalWeight ?? 50,
        isDefault: true,
    };
};

export const getClassGradebook = async (classId: string, studentId?: string) => {
    const weightConfig = await getGradeWeights(classId);
    const quizWeight = weightConfig.quizWeight ?? 0.3;
    const assignmentWeight = weightConfig.assignmentWeight ?? 0.4;
    const midtermWeight = weightConfig.midtermWeight ?? 0.3;

    const [classStudents, erpGrades] = await Promise.all([
        prisma.classStudent.findMany({
            where: { classId, registrationStatus: "ENROLLED" },
            include: {
                student: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                username: true,
                                email: true,
                                role: true,
                                status: true,
                                profile: true,
                            },
                        },
                        quizAttempts: {
                            where: { quiz: { classId } },
                            orderBy: { score: 'desc' }
                        },
                        assignmentSubmissions: {
                            where: { assignment: { classId } },
                            orderBy: { score: 'desc' }
                        }
                    }
                }
            }
        }),
        prisma.grade.findMany({ where: { classId } }),
    ]);

    const erpGradeMap = new Map(erpGrades.map((g) => [g.studentId, g]));

    const studentSummaries = classStudents.map((cs: any) => {
        const student = cs.student;
        const erpGrade = erpGradeMap.get(student.id);

        // Best scores for quizzes
        const quizScores: Record<string, number | null> = {};
        for (const att of student.quizAttempts) {
            if (quizScores[att.quizId] === undefined || (att.score && att.score > (quizScores[att.quizId] || 0))) {
                quizScores[att.quizId] = att.score;
            }
        }

        // Best scores for assignments
        const assignScores: Record<string, number | null> = {};
        for (const sub of student.assignmentSubmissions) {
            if (assignScores[sub.assignmentId] === undefined || (sub.score && sub.score > (assignScores[sub.assignmentId] || 0))) {
                assignScores[sub.assignmentId] = sub.score;
            }
        }

        // Calculate averages
        const quizValues = Object.values(quizScores).filter((v): v is number => v !== null);
        const avgQuiz = quizValues.length > 0 ? (quizValues.reduce((a, b) => a + b, 0) / quizValues.length) : null;

        const assignValues = Object.values(assignScores).filter((v): v is number => v !== null);
        const avgAssign = assignValues.length > 0 ? (assignValues.reduce((a, b) => a + b, 0) / assignValues.length) : null;

        // Weighted Process Score (thang 10)
        let processScore: number | null = null;
        if (avgQuiz !== null || avgAssign !== null) {
            const qPart = (avgQuiz ?? 0) * quizWeight;
            const aPart = ((avgAssign ?? 0) / 10) * assignmentWeight; // assignments usually 100 max -> / 10
            const totalWeights = (avgQuiz !== null ? quizWeight : 0) + (avgAssign !== null ? assignmentWeight : 0);
            processScore = totalWeights > 0 ? Math.round(((qPart + aPart) / totalWeights) * 10) / 10 : null;
        }

        const midtermScore = erpGrade?.midtermScore ?? null;
        const finalScore = erpGrade?.finalScore ?? null;
        const erpProcessScore = erpGrade?.processScore ?? null;

        let weightedScore: number | null = null;
        if (avgQuiz !== null || avgAssign !== null || midtermScore !== null) {
            const qPart = (avgQuiz ?? 0) * quizWeight;
            const aPart = ((avgAssign ?? 0) / 10) * assignmentWeight;
            const mPart = (midtermScore ?? 0) * midtermWeight;
            const activeWeight =
                (avgQuiz !== null ? quizWeight : 0) +
                (avgAssign !== null ? assignmentWeight : 0) +
                (midtermScore !== null ? midtermWeight : 0);
            weightedScore = activeWeight > 0 ? Math.round(((qPart + aPart + mPart) / activeWeight) * 10) / 10 : null;
        }

        return {
            studentId: student.id,
            studentCode: student.studentCode,
            fullName: student.user.profile?.fullName,
            quizScores,
            assignScores,
            avgQuiz,
            avgAssign,
            processScore,
            midtermScore,
            finalScore,
            erpProcessScore,
            totalScore: erpGrade?.totalScore ?? null,
            letterGrade: erpGrade?.letterGrade ?? null,
            gradeStatus: erpGrade?.gradeStatus ?? null,
            weightedScore,
        };
    });

    // Rank students
    studentSummaries.sort((a, b) => (b.weightedScore ?? b.processScore ?? 0) - (a.weightedScore ?? a.processScore ?? 0));
    const ranked = studentSummaries.map((s, idx) => ({ ...s, rank: idx + 1 }));

    // If student, filter to only return my rank and summary (never leak classmates)
    if (studentId) {
        const myRecord = ranked.find(r => r.studentId === studentId) || null;
        return {
            isStudentView: true,
            weightConfig,
            myGrade: myRecord,
            roster: myRecord ? [myRecord] : [],
            totalStudents: ranked.length
        };
    }

    return {
        isStudentView: false,
        weightConfig,
        roster: ranked
    };
};

export const syncGradebookToErp = async (classId: string, syncedById?: string) => {
    const lockedGrade = await prisma.grade.findFirst({
        where: {
            classId,
            OR: [
                { isLocked: true },
                { gradeStatus: { in: ["LOCKED", "PUBLISHED"] } },
            ],
        },
        select: { id: true },
    });

    if (lockedGrade) {
        throw new AppError(
            409,
            "GRADEBOOK_LOCKED",
            "Bảng điểm học phần đã khóa hoặc đã công bố, không thể đồng bộ ghi đè từ LMS."
        );
    }

    const gradebook = await getClassGradebook(classId);
    if (!gradebook.roster) throw new AppError(404, "GRADEBOOK_NOT_FOUND", "Không thể tính toán sổ điểm LMS.");

    let syncedCount = 0;
    let skippedCount = 0;
    const syncedDetails: { studentId: string; processScore: number }[] = [];

    await prisma.$transaction(async (tx) => {
        for (const record of gradebook.roster) {
            if (record.processScore !== null && record.processScore !== undefined) {
                await tx.grade.upsert({
                    where: { classId_studentId: { classId, studentId: record.studentId } },
                    update: { processScore: record.processScore },
                    create: {
                        classId,
                        studentId: record.studentId,
                        processScore: record.processScore,
                    },
                });
                syncedCount++;
                syncedDetails.push({ studentId: record.studentId, processScore: record.processScore });
            } else {
                skippedCount++;
            }
        }

        if (syncedById) {
            await tx.lmsGradebookSyncLog.create({
                data: {
                    classId,
                    syncedById,
                    syncedCount,
                    skippedCount,
                    details: { syncedStudents: syncedDetails.slice(0, 100) },
                },
            });
        }
    });

    return {
        message: `Đã đồng bộ ${syncedCount} sinh viên sang bảng điểm ERP thành công!`,
        syncedCount,
        skippedCount,
    };
};

export const getAdminSupervisionSummary = async (academicYear?: string, semester?: number) => {
    const where: any = {};
    if (academicYear) where.academicYear = academicYear;
    if (semester !== undefined) where.semester = semester;

    const classes = await prisma.class.findMany({
        where,
        include: {
            course: true,
            teacher: { include: { user: { select: SAFE_USER_SELECT } } },
            _count: {
                select: {
                    lmsmodules: true,
                    assignments: true,
                    quizzes: true,
                    virtualClassrooms: true,
                    students: true,
                },
            },
            assignments: {
                include: {
                    submissions: { where: { score: null }, select: { id: true } },
                },
            },
            lmsSyncLogs: {
                orderBy: { createdAt: "desc" },
                take: 1,
            },
        },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }, { code: "asc" }],
    });

    const summary = classes.map((cls) => {
        const ungradedSubmissions = cls.assignments.reduce((sum, a) => sum + a.submissions.length, 0);
        return {
            classId: cls.id,
            classCode: cls.code,
            className: `${cls.course.name} (${cls.code})`,
            courseName: cls.course.name,
            teacherName: cls.teacher?.user.profile?.fullName || null,
            academicYear: cls.academicYear,
            semester: cls.semester,
            assignmentStatus: cls.assignmentStatus,
            enrolledStudents: cls._count.students,
            modulesCount: cls._count.lmsmodules,
            assignmentsCount: cls._count.assignments,
            quizzesCount: cls._count.quizzes,
            virtualClassroomsCount: cls._count.virtualClassrooms,
            ungradedSubmissions,
            lastGradebookSync: cls.lmsSyncLogs[0] || null,
        };
    });

    return {
        totalClasses: summary.length,
        totalUngradedSubmissions: summary.reduce((s, c) => s + c.ungradedSubmissions, 0),
        classes: summary,
    };
};

export const sendAtRiskReminders = async (
    classId: string,
    payload?: { studentIds?: string[]; message?: string }
) => {
    const cls = await prisma.class.findUnique({
        where: { id: classId },
        include: { course: true },
    });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    let targetStudentIds = payload?.studentIds;
    if (!targetStudentIds || targetStudentIds.length === 0) {
        const analytics = await getClassAnalytics(classId);
        targetStudentIds = analytics.atRiskStudents.map((s: any) => s.studentId);
    }

    if (targetStudentIds.length === 0) {
        return { remindedCount: 0, message: "Không có sinh viên nào trong nhóm cảnh báo học tập." };
    }

    const students = await prisma.student.findMany({
        where: { id: { in: targetStudentIds } },
        select: { id: true, userId: true },
    });

    const customMsg =
        payload?.message ||
        `Điểm quá trình môn ${cls.course.name} (${cls.code}) đang ở mức thấp hoặc bạn còn bài tập/quiz chưa hoàn thành.`;

    if (students.length > 0) {
        await prisma.unifiedNotification.createMany({
            data: students.map((s) => ({
                userId: s.userId,
                source: "LMS",
                title: `Nhắc nhở tiến độ học tập: ${cls.course.name}`,
                content: customMsg,
                linkTab: "lms",
                refId: cls.id,
            })),
        });
    }

    return {
        remindedCount: students.length,
        message: `Đã gửi nhắc nhở học tập tới ${students.length} sinh viên.`,
    };
};

export const getClassAnalytics = async (classId: string) => {
    const gradebook = await getClassGradebook(classId);
    const roster = gradebook.roster || [];
    const scores = roster.map(r => r.processScore).filter((s): s is number => s !== null);

    const max = scores.length > 0 ? Math.max(...scores) : 0;
    const min = scores.length > 0 ? Math.min(...scores) : 0;
    const avg = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;

    // Standard deviation
    const variance = scores.length > 0
        ? scores.reduce((sum, s) => sum + Math.pow(s - avg, 2), 0) / scores.length
        : 0;
    const stdDev = Math.round(Math.sqrt(variance) * 100) / 100;

    // Only flag students as at-risk when the class actually has graded scores;
    // do not flag 100% of untested students in a newly created class.
    const atRiskStudents = scores.length > 0
        ? roster.filter(r => r.processScore !== null && r.processScore < 5.0)
        : [];
    const untestedStudentsCount = roster.filter(r => r.processScore === null).length;

    return {
        totalStudents: roster.length,
        testedStudents: scores.length,
        untestedStudentsCount,
        maxScore: max,
        minScore: min,
        avgScore: avg,
        stdDev,
        atRiskStudentsCount: atRiskStudents.length,
        atRiskStudents: atRiskStudents.map(s => ({
            studentId: s.studentId,
            studentCode: s.studentCode,
            fullName: s.fullName,
            processScore: s.processScore
        }))
    };
};

// =============================================================================
// 6. LỊCH HỌC TẬP, NHẮC HẠN & THÔNG BÁO (CALENDAR & NOTIFICATIONS)
// =============================================================================

export const getUserCalendar = async (user: { role: string; studentId?: string; teacherId?: string }) => {
    const classInclude = {
        course: true,
        assignments: true,
        quizzes: true,
        virtualClassrooms: true,
        schedules: true,
        exams: true,
    };

    let classes: any[] = [];
    if (user.role === "STUDENT") {
        if (!user.studentId) return [];
        const enrollments = await prisma.classStudent.findMany({
            where: { studentId: user.studentId, registrationStatus: "ENROLLED" },
            include: { class: { include: classInclude } },
        });
        classes = enrollments.map((e) => e.class);
    } else if (user.role === "TEACHER") {
        if (!user.teacherId) return [];
        classes = await prisma.class.findMany({
            where: {
                OR: [
                    { teacherId: user.teacherId },
                    { practiceGroups: { some: { teacherId: user.teacherId } } },
                ],
            },
            include: classInclude,
        });
    } else {
        classes = await prisma.class.findMany({
            where: { assignmentStatus: "APPROVED" },
            include: classInclude,
            take: 50,
            orderBy: { updatedAt: "desc" },
        });
    }

    const events: any[] = [];

    for (const cls of classes) {
        for (const a of cls.assignments || []) {
            events.push({
                type: "ASSIGNMENT",
                title: `Hạn nộp bài tập: ${a.title}`,
                course: cls.course.name,
                classCode: cls.code,
                deadline: a.deadline,
                referenceId: a.id,
            });
        }
        for (const q of cls.quizzes || []) {
            events.push({
                type: "QUIZ",
                title: `Kiểm tra Quiz: ${q.title}`,
                course: cls.course.name,
                classCode: cls.code,
                openTime: q.openTime,
                closeTime: q.closeTime,
                durationMinutes: q.durationMinutes,
                referenceId: q.id,
            });
        }
        for (const vc of cls.virtualClassrooms || []) {
            events.push({
                type: "LIVE_CLASS",
                title: `Lớp học trực tuyến: ${vc.title}`,
                course: cls.course.name,
                classCode: cls.code,
                startTime: vc.startTime,
                meetingUrl: vc.meetingUrl,
                referenceId: vc.id,
            });
        }
        for (const ex of cls.exams || []) {
            events.push({
                type: "EXAM",
                title: `Lịch thi (${ex.examType}): ${cls.course.name}`,
                course: cls.course.name,
                classCode: cls.code,
                date: ex.examDate,
                shift: ex.shift,
                room: ex.room,
                referenceId: ex.id,
            });
        }
        for (const sc of cls.schedules || []) {
            events.push({
                type: "CLASS_SCHEDULE",
                title: `Học trên lớp (${sc.shift} - Phòng ${sc.room})`,
                course: cls.course.name,
                classCode: cls.code,
                date: sc.date,
                shift: sc.shift,
                room: sc.room,
                sessionType: sc.sessionType,
                referenceId: sc.id,
            });
        }
    }

    return events.sort(
        (a, b) =>
            new Date(a.deadline || a.openTime || a.startTime || a.date).getTime() -
            new Date(b.deadline || b.openTime || b.startTime || b.date).getTime()
    );
};

export const getStudentCalendar = async (studentId: string) => {
    return getUserCalendar({ role: "STUDENT", studentId });
};

export const createCourseAnnouncement = async (classId: string, authorId: string, data: any) => {
    return prisma.$transaction(async (tx) => {
        const announcement = await tx.courseAnnouncement.create({
            data: {
                classId,
                authorId,
                title: data.title,
                content: data.content,
                isPinned: data.isPinned ?? false
            }
        });

        // Broadcast notification to all enrolled students
        const students = await tx.classStudent.findMany({
            where: { classId, registrationStatus: "ENROLLED" },
            include: { student: true }
        });

        for (const cs of students) {
            await tx.notification.create({
                data: {
                    userId: cs.student.userId,
                    title: `Thông báo lớp học: ${data.title}`,
                    message: data.content.substring(0, 100),
                    type: "ANNOUNCEMENT",
                    referenceId: announcement.id
                }
            });
        }

        return announcement;
    });
};

export const getCourseAnnouncements = async (classId: string) => {
    return prisma.courseAnnouncement.findMany({
        where: { classId },
        include: {
            author: { select: { id: true, email: true, profile: { select: { fullName: true } } } }
        },
        orderBy: [
            { isPinned: 'desc' },
            { createdAt: 'desc' }
        ]
    });
};

export const getUserNotifications = async (userId: string) => {
    return prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50
    });
};

export const markNotificationRead = async (notificationId: string, userId: string) => {
    return prisma.notification.update({
        where: { id: notificationId },
        data: { isRead: true }
    });
};
