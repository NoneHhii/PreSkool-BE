import prisma from "../../config/prisma";
import { AppError } from "../../utils/errors.ts";

// =============================================================================
// SCHOLARSHIPS (HỌC BỔNG)
// =============================================================================
export const listScholarships = async (query?: { academicYear?: string; semester?: number; isActive?: boolean }) => {
    const where: any = {};
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined) where.semester = query.semester;
    if (query?.isActive !== undefined) where.isActive = query.isActive;

    return prisma.scholarship.findMany({
        where,
        include: {
            _count: { select: { grants: true } },
            grants: {
                include: {
                    student: {
                        include: {
                            user: { include: { profile: true } },
                            major: true,
                        },
                    },
                },
            },
        },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }, { createdAt: "desc" }],
    });
};

export const createScholarship = async (data: {
    code: string;
    name: string;
    academicYear: string;
    semester: number;
    amount: number;
    minGpa?: number;
    minTrainingPt?: number;
    quota?: number;
    isActive?: boolean;
}) => {
    const existing = await prisma.scholarship.findUnique({ where: { code: data.code } });
    if (existing) {
        throw new AppError(409, "SCHOLARSHIP_CODE_EXISTS", `Mã học bổng ${data.code} đã tồn tại.`);
    }

    return prisma.scholarship.create({
        data: {
            code: data.code,
            name: data.name,
            academicYear: data.academicYear,
            semester: data.semester,
            amount: data.amount,
            minGpa: data.minGpa ?? 3.2,
            minTrainingPt: data.minTrainingPt ?? 80,
            quota: data.quota ?? null,
            isActive: data.isActive ?? true,
        },
    });
};

export const updateScholarship = async (id: string, data: any) => {
    const existing = await prisma.scholarship.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "SCHOLARSHIP_NOT_FOUND", "Không tìm thấy quỹ học bổng.");

    return prisma.scholarship.update({
        where: { id },
        data: {
            ...(data.code !== undefined ? { code: data.code } : {}),
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.academicYear !== undefined ? { academicYear: data.academicYear } : {}),
            ...(data.semester !== undefined ? { semester: data.semester } : {}),
            ...(data.amount !== undefined ? { amount: data.amount } : {}),
            ...(data.minGpa !== undefined ? { minGpa: data.minGpa } : {}),
            ...(data.minTrainingPt !== undefined ? { minTrainingPt: data.minTrainingPt } : {}),
            ...(data.quota !== undefined ? { quota: data.quota } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
    });
};

export const getEligibleStudentsForScholarship = async (scholarshipId: string) => {
    const scholarship = await prisma.scholarship.findUnique({
        where: { id: scholarshipId },
        include: { grants: { select: { studentId: true } } },
    });
    if (!scholarship) throw new AppError(404, "SCHOLARSHIP_NOT_FOUND", "Không tìm thấy quỹ học bổng.");

    const grantedSet = new Set(scholarship.grants.map((g) => g.studentId));

    const students = await prisma.student.findMany({
        where: { status: "ACTIVE" },
        include: {
            user: { include: { profile: true } },
            major: true,
            trainingPoints: {
                where: {
                    academicYear: scholarship.academicYear,
                    semester: scholarship.semester,
                },
            },
            grades: {
                where: { gpa4: { not: null } },
                include: { class: { include: { course: true } } },
            },
        },
    });

    const eligible = [];
    for (const s of students) {
        const tp = s.trainingPoints[0];
        const tpScore = tp?.finalScore ?? tp?.ctsvScore ?? tp?.advisorScore ?? 0;

        // Term GPA if grades exist for matching year/semester, fallback cumulative GPA
        const termGrades = s.grades.filter(
            (g) => g.class.academicYear === scholarship.academicYear && g.class.semester === scholarship.semester
        );
        const gradesToUse = termGrades.length > 0 ? termGrades : s.grades;

        let totalWeight = 0;
        let weightedGpa = 0;
        for (const g of gradesToUse) {
            if (g.gpa4 === null) continue;
            const cr = g.class.course.credits || 1;
            weightedGpa += g.gpa4 * cr;
            totalWeight += cr;
        }
        const computedGpa = totalWeight > 0 ? Number((weightedGpa / totalWeight).toFixed(2)) : 0;

        if (computedGpa >= scholarship.minGpa && tpScore >= scholarship.minTrainingPt) {
            eligible.push({
                studentId: s.id,
                studentCode: s.studentCode,
                fullName: s.user.profile?.fullName || s.user.email,
                majorName: s.major?.name || null,
                gpa: computedGpa,
                trainingPoint: tpScore,
                alreadyGranted: grantedSet.has(s.id),
            });
        }
    }

    eligible.sort((a, b) => b.gpa - a.gpa || b.trainingPoint - a.trainingPoint);
    return { scholarship, eligible };
};

export const grantScholarship = async (
    scholarshipId: string,
    data: { studentIds: string[]; amount?: number; decisionNo?: string }
) => {
    const scholarship = await prisma.scholarship.findUnique({
        where: { id: scholarshipId },
        include: { _count: { select: { grants: true } } },
    });
    if (!scholarship) throw new AppError(404, "SCHOLARSHIP_NOT_FOUND", "Không tìm thấy quỹ học bổng.");

    const grantAmount = data.amount ?? scholarship.amount;
    const students = await prisma.student.findMany({
        where: { id: { in: data.studentIds } },
        select: { id: true, userId: true },
    });

    if (students.length === 0) {
        throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên hợp lệ để trao học bổng.");
    }

    const granted: any[] = [];
    await prisma.$transaction(async (tx) => {
        for (const student of students) {
            const existingGrant = await tx.studentScholarship.findUnique({
                where: { scholarshipId_studentId: { scholarshipId, studentId: student.id } },
            });
            if (existingGrant) continue;

            if (scholarship.quota && scholarship._count.grants + granted.length >= scholarship.quota) {
                throw new AppError(400, "SCHOLARSHIP_QUOTA_EXCEEDED", `Đã vượt chỉ tiêu suất học bổng (${scholarship.quota}).`);
            }

            const created = await tx.studentScholarship.create({
                data: {
                    scholarshipId,
                    studentId: student.id,
                    amount: grantAmount,
                    decisionNo: data.decisionNo ?? null,
                    status: "GRANTED",
                },
            });
            granted.push(created);

            await tx.unifiedNotification.create({
                data: {
                    userId: student.userId,
                    source: "AFFAIRS",
                    title: "Quyết định cấp học bổng",
                    content: `Bạn được xét cấp học bổng "${scholarship.name}" (${grantAmount.toLocaleString("vi-VN")} VNĐ).`,
                    linkTab: "affairs",
                    refId: created.id,
                },
            });
        }
    });

    return { grantedCount: granted.length, grants: granted };
};

// =============================================================================
// DISCIPLINE RECORDS (KỶ LUẬT SINH VIÊN)
// =============================================================================
export const listDisciplineRecords = async (studentId?: string) => {
    return prisma.disciplineRecord.findMany({
        where: studentId ? { studentId } : {},
        include: {
            student: {
                include: {
                    user: { include: { profile: true } },
                    homeroomClass: true,
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const createDisciplineRecord = async (
    data: {
        studentId: string;
        academicYear: string;
        semester: number;
        level: string;
        decisionNumber: string;
        effectiveDate: string;
        reason: string;
    },
    createdById: string
) => {
    const student = await prisma.student.findUnique({ where: { id: data.studentId } });
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");

    return prisma.$transaction(async (tx) => {
        const record = await tx.disciplineRecord.create({
            data: {
                studentId: data.studentId,
                academicYear: data.academicYear,
                semester: data.semester,
                level: data.level,
                decisionNumber: data.decisionNumber,
                effectiveDate: new Date(data.effectiveDate),
                reason: data.reason,
                createdById,
            },
        });

        if (data.level === "SUSPENSION") {
            await tx.student.update({
                where: { id: student.id },
                data: { status: "SUSPENDED" },
            });
        } else if (data.level === "EXPULSION") {
            await tx.student.update({
                where: { id: student.id },
                data: { status: "DROPPED" },
            });
        }

        await tx.unifiedNotification.create({
            data: {
                userId: student.userId,
                source: "AFFAIRS",
                title: `Thông báo quyết định kỷ luật (${data.level})`,
                content: `Số QĐ ${data.decisionNumber}: ${data.reason}`,
                linkTab: "affairs",
                refId: record.id,
            },
        });

        return record;
    });
};

export const deleteDisciplineRecord = async (id: string) => {
    const existing = await prisma.disciplineRecord.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "DISCIPLINE_NOT_FOUND", "Không tìm thấy quyết định kỷ luật.");
    await prisma.disciplineRecord.delete({ where: { id } });
    return { deletedId: id };
};

// =============================================================================
// TEACHER EVALUATION SURVEYS (KHẢO SÁT ĐÁNH GIÁ GIẢNG VIÊN)
// =============================================================================
export const listEvaluationSurveys = async (onlyOpen = false) => {
    return prisma.teacherEvaluationSurvey.findMany({
        where: onlyOpen ? { isOpen: true } : {},
        include: {
            _count: { select: { submissions: true } },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const createEvaluationSurvey = async (data: {
    academicYear: string;
    semester: number;
    title: string;
    isOpen?: boolean;
    questions: any[];
}) => {
    return prisma.teacherEvaluationSurvey.create({
        data: {
            academicYear: data.academicYear,
            semester: data.semester,
            title: data.title,
            isOpen: data.isOpen ?? true,
            questions: data.questions,
        },
    });
};

export const updateEvaluationSurvey = async (id: string, data: any) => {
    const existing = await prisma.teacherEvaluationSurvey.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "SURVEY_NOT_FOUND", "Không tìm thấy đợt khảo sát.");

    return prisma.teacherEvaluationSurvey.update({
        where: { id },
        data: {
            ...(data.academicYear !== undefined ? { academicYear: data.academicYear } : {}),
            ...(data.semester !== undefined ? { semester: data.semester } : {}),
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.isOpen !== undefined ? { isOpen: data.isOpen } : {}),
            ...(data.questions !== undefined ? { questions: data.questions } : {}),
        },
    });
};

export const submitEvaluation = async (
    surveyId: string,
    studentId: string,
    data: { classId: string; ratings: Record<string, number>; comment?: string }
) => {
    const survey = await prisma.teacherEvaluationSurvey.findUnique({ where: { id: surveyId } });
    if (!survey) throw new AppError(404, "SURVEY_NOT_FOUND", "Không tìm thấy đợt khảo sát.");
    if (!survey.isOpen) throw new AppError(400, "SURVEY_CLOSED", "Đợt khảo sát đánh giá giảng viên đã đóng.");

    const enrollment = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId: data.classId, studentId } },
    });
    if (!enrollment || enrollment.registrationStatus !== "ENROLLED") {
        throw new AppError(403, "NOT_ENROLLED_IN_CLASS", "Bạn chỉ có thể đánh giá các lớp học phần mà bạn đang theo học.");
    }

    const existing = await prisma.teacherEvaluationSubmission.findUnique({
        where: {
            surveyId_classId_studentId: { surveyId, classId: data.classId, studentId },
        },
    });
    if (existing) {
        throw new AppError(409, "ALREADY_EVALUATED", "Bạn đã gửi đánh giá cho lớp học phần này trong đợt khảo sát.");
    }

    return prisma.teacherEvaluationSubmission.create({
        data: {
            surveyId,
            classId: data.classId,
            studentId,
            ratings: data.ratings,
            comment: data.comment ?? null,
        },
    });
};

export const getEvaluationSurveyResults = async (surveyId: string, teacherIdFilter?: string) => {
    const survey = await prisma.teacherEvaluationSurvey.findUnique({ where: { id: surveyId } });
    if (!survey) throw new AppError(404, "SURVEY_NOT_FOUND", "Không tìm thấy đợt khảo sát.");

    const submissions = await prisma.teacherEvaluationSubmission.findMany({
        where: {
            surveyId,
            ...(teacherIdFilter ? { class: { teacherId: teacherIdFilter } } : {}),
        },
        include: {
            class: {
                include: {
                    course: true,
                    teacher: { include: { user: { include: { profile: true } } } },
                },
            },
        },
    });

    const grouped = new Map<
        string,
        {
            classId: string;
            classCode: string;
            courseName: string;
            teacherId: string | null;
            teacherName: string | null;
            submissionCount: number;
            questionSums: Record<string, { sum: number; count: number }>;
            comments: string[];
        }
    >();

    for (const sub of submissions) {
        const entry = grouped.get(sub.classId) ?? {
            classId: sub.classId,
            classCode: sub.class.code,
            courseName: sub.class.course.name,
            teacherId: sub.class.teacherId,
            teacherName: sub.class.teacher?.user.profile?.fullName || null,
            submissionCount: 0,
            questionSums: {},
            comments: [],
        };

        entry.submissionCount += 1;
        const ratingsObj = (sub.ratings as Record<string, number>) || {};
        for (const [key, val] of Object.entries(ratingsObj)) {
            const num = Number(val);
            if (!Number.isFinite(num)) continue;
            if (!entry.questionSums[key]) entry.questionSums[key] = { sum: 0, count: 0 };
            entry.questionSums[key].sum += num;
            entry.questionSums[key].count += 1;
        }
        if (sub.comment && sub.comment.trim()) {
            entry.comments.push(sub.comment.trim());
        }
        grouped.set(sub.classId, entry);
    }

    const classes = Array.from(grouped.values()).map((c) => {
        const averageRatings: Record<string, number> = {};
        let totalAvgSum = 0;
        let totalAvgCount = 0;
        for (const [k, stat] of Object.entries(c.questionSums)) {
            const avg = Number((stat.sum / Math.max(1, stat.count)).toFixed(2));
            averageRatings[k] = avg;
            totalAvgSum += avg;
            totalAvgCount += 1;
        }
        return {
            classId: c.classId,
            classCode: c.classCode,
            courseName: c.courseName,
            teacherId: c.teacherId,
            teacherName: c.teacherName,
            submissionCount: c.submissionCount,
            overallAverage: totalAvgCount > 0 ? Number((totalAvgSum / totalAvgCount).toFixed(2)) : 0,
            averageRatings,
            comments: c.comments,
        };
    });

    return { survey, totalSubmissions: submissions.length, classes };
};

export const deleteEvaluationSurvey = async (id: string) => {
    const existing = await prisma.teacherEvaluationSurvey.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "SURVEY_NOT_FOUND", "Không tìm thấy đợt khảo sát.");

    await prisma.teacherEvaluationSurvey.delete({ where: { id } });
    return { deletedId: id };
};
