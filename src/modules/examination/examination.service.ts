import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

const DEFAULT_WEIGHTS = { processWeight: 0.2, midtermWeight: 0.3, finalWeight: 0.5 };
const MAX_ABSENCE_RATE = 20;

const resolveClassWeights = (syllabus: any) => {
    const gw = syllabus?.gradeWeights;
    if (gw && typeof gw.processWeight === "number" && typeof gw.midtermWeight === "number" && typeof gw.finalWeight === "number") {
        return {
            processWeight: gw.processWeight,
            midtermWeight: gw.midtermWeight,
            finalWeight: gw.finalWeight,
        };
    }
    return DEFAULT_WEIGHTS;
};

const convertScoreToGradeScale = (totalScore: number) => {
    const rounded = Math.round(totalScore * 100) / 100;
    if (rounded >= 8.5) return { totalScore: rounded, letterGrade: "A", gpa4: 4.0, isPassed: true };
    if (rounded >= 8.0) return { totalScore: rounded, letterGrade: "B+", gpa4: 3.5, isPassed: true };
    if (rounded >= 7.0) return { totalScore: rounded, letterGrade: "B", gpa4: 3.0, isPassed: true };
    if (rounded >= 6.5) return { totalScore: rounded, letterGrade: "C+", gpa4: 2.5, isPassed: true };
    if (rounded >= 5.5) return { totalScore: rounded, letterGrade: "C", gpa4: 2.0, isPassed: true };
    if (rounded >= 5.0) return { totalScore: rounded, letterGrade: "D+", gpa4: 1.5, isPassed: true };
    if (rounded >= 4.0) return { totalScore: rounded, letterGrade: "D", gpa4: 1.0, isPassed: true };
    return { totalScore: rounded, letterGrade: "F", gpa4: 0.0, isPassed: false };
};

const getClassAbsenceRates = async (classId: string) => {
    const [schedules, enrollments] = await Promise.all([
        prisma.schedule.findMany({
            where: { classId, status: { in: ["ACTIVE", "MAKEUP"] } },
            select: { id: true, practiceGroupId: true },
        }),
        prisma.classStudent.findMany({
            where: { classId, registrationStatus: "ENROLLED" },
            select: { studentId: true, practiceGroupId: true },
        }),
    ]);
    if (schedules.length === 0) return new Map<string, number>();

    const absences = await prisma.attendance.findMany({
        where: {
            scheduleId: { in: schedules.map((s) => s.id) },
            status: { in: ["ABSENT", "EXCUSED"] },
        },
        select: { studentId: true, scheduleId: true },
    });

    const absByStudent = new Map<string, Set<string>>();
    for (const a of absences) {
        const set = absByStudent.get(a.studentId) || new Set<string>();
        set.add(a.scheduleId);
        absByStudent.set(a.studentId, set);
    }

    const rateMap = new Map<string, number>();
    for (const enr of enrollments) {
        const applicableSchedules = schedules.filter(
            (s) => !s.practiceGroupId || s.practiceGroupId === enr.practiceGroupId
        );
        const totalSessions = applicableSchedules.length;
        if (totalSessions === 0) {
            rateMap.set(enr.studentId, 0);
            continue;
        }
        const stuAbsSet = absByStudent.get(enr.studentId);
        const absCount = stuAbsSet
            ? applicableSchedules.filter((s) => stuAbsSet.has(s.id)).length
            : 0;
        const rate = Math.round(((absCount / totalSessions) * 100) * 10) / 10;
        rateMap.set(enr.studentId, rate);
    }
    return rateMap;
};

export const getExams = async (user: { role: string; studentId?: string; teacherId?: string }) => {
    const where: any = {};
    if (user.role === "STUDENT") {
        if (!user.studentId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ sinh viên.");
        where.class = {
            students: { some: { studentId: user.studentId, registrationStatus: "ENROLLED" } },
        };
    } else if (user.role === "TEACHER") {
        if (!user.teacherId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ giảng viên.");
        where.class = { teacherId: user.teacherId };
    }

    return prisma.exam.findMany({
        where,
        include: {
            class: { include: { course: true } },
            rooms: {
                include: {
                    students: user.role === "STUDENT" && user.studentId
                        ? { where: { studentId: user.studentId } }
                        : true,
                },
            },
        },
        orderBy: { examDate: "asc" },
    });
};

export const createExam = async (data: {
    classId: string;
    examDate: string;
    examType: "MULTIPLE_CHOICE" | "ESSAY" | "ORAL" | "PROJECT";
    shift?: string;
    room?: string;
}) => {
    const cls = await prisma.class.findUnique({ where: { id: data.classId } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    return prisma.$transaction(async (tx) => {
        const examSchedule = await tx.schedule.create({
            data: {
                classId: data.classId,
                date: new Date(data.examDate),
                shift: data.shift || "Ca thi",
                room: data.room || "Phòng thi",
                type: "EXAM",
                status: "ACTIVE",
            },
        });

        return tx.exam.create({
            data: {
                classId: data.classId,
                examDate: new Date(data.examDate),
                examType: data.examType,
                shift: data.shift || "Ca thi",
                room: data.room || "Phòng thi",
                scheduleId: examSchedule.id,
            },
            include: { class: { include: { course: true } } },
        });
    });
};

export const assignRoomsAndStudents = async (examId: string, rooms: { roomName: string; capacity: number }[]) => {
    const exam = await prisma.exam.findUnique({
        where: { id: examId },
        include: { class: { include: { students: { where: { registrationStatus: "ENROLLED" }, include: { student: true } } } } },
    });
    if (!exam) throw new AppError(404, "EXAM_NOT_FOUND", "Không tìm thấy ca thi.");

    const absenceRates = await getClassAbsenceRates(exam.classId);
    const students = exam.class.students;

    const eligibleCount = students.filter((cs) => (absenceRates.get(cs.studentId) ?? 0) <= MAX_ABSENCE_RATE).length;
    const totalCap = rooms.reduce((acc, r) => acc + r.capacity, 0);
    if (totalCap < eligibleCount) {
        throw new AppError(400, "INSUFFICIENT_ROOM_CAPACITY", `Tổng sức chứa phòng thi (${totalCap}) nhỏ hơn số sinh viên đủ điều kiện dự thi (${eligibleCount}).`);
    }

    return prisma.$transaction(async (tx) => {
        await tx.examRoom.deleteMany({ where: { examId } });

        let studentIndex = 0;
        for (const roomData of rooms) {
            const room = await tx.examRoom.create({
                data: {
                    examId,
                    roomName: roomData.roomName,
                    capacity: roomData.capacity,
                },
            });

            let sbdCounter = 1;
            while (sbdCounter <= roomData.capacity && studentIndex < students.length) {
                const classStudent = students[studentIndex];
                const absRate = absenceRates.get(classStudent.studentId) ?? 0;
                const isEligible = absRate <= MAX_ABSENCE_RATE;

                await tx.examStudent.create({
                    data: {
                        examRoomId: room.id,
                        studentId: classStudent.studentId,
                        sbd: sbdCounter.toString().padStart(3, "0"),
                        isEligible,
                        ineligibilityReason: isEligible ? null : `Vắng ${absRate}% (> ${MAX_ABSENCE_RATE}%)`,
                    },
                });

                sbdCounter++;
                studentIndex++;
            }
        }

        return { message: "Đã xếp phòng thi và sinh số báo danh thành công" };
    });
};

export const getClassGrades = async (
    classId: string,
    user: { role: string; teacherId?: string }
) => {
    const cls = await prisma.class.findUnique({
        where: { id: classId },
        include: {
            course: true,
            students: {
                where: { registrationStatus: "ENROLLED" },
                include: {
                    student: {
                        include: { user: { include: { profile: true } } },
                    },
                },
            },
            grades: true,
        },
    });

    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    if (user.role === "TEACHER" && cls.teacherId !== user.teacherId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải giảng viên phụ trách lớp học phần này.");
    }

    const weights = resolveClassWeights(cls.syllabus);
    const absenceRates = await getClassAbsenceRates(classId);
    const gradeMap = new Map(cls.grades.map((g) => [g.studentId, g]));

    let gradeStatus: "DRAFT" | "LOCKED" | "PUBLISHED" = "DRAFT";
    if (cls.grades.some((g) => g.gradeStatus === "PUBLISHED")) {
        gradeStatus = "PUBLISHED";
    } else if (cls.grades.some((g) => g.gradeStatus === "LOCKED" || g.isLocked)) {
        gradeStatus = "LOCKED";
    }

    const students = cls.students
        .map((cs) => {
            const g = gradeMap.get(cs.studentId);
            const absenceRate = absenceRates.get(cs.studentId) ?? 0;
            const isExamBanned = absenceRate > MAX_ABSENCE_RATE;
            return {
                gradeId: g?.id || null,
                studentId: cs.studentId,
                studentCode: cs.student.studentCode,
                fullName: cs.student.user.profile?.fullName || cs.student.studentCode,
                absenceRate,
                isExamBanned,
                processScore: g?.processScore ?? null,
                midtermScore: g?.midtermScore ?? null,
                finalScore: g?.finalScore ?? null,
                totalScore: g?.totalScore ?? null,
                letterGrade: g?.letterGrade ?? null,
                gpa4: g?.gpa4 ?? null,
                isPassed: g?.isPassed ?? null,
                gradeStatus: g?.gradeStatus ?? "DRAFT",
            };
        })
        .sort((a, b) => a.studentCode.localeCompare(b.studentCode));

    return {
        classInfo: {
            id: cls.id,
            code: cls.code,
            courseName: cls.course.name,
            credits: cls.course.credits,
        },
        weights,
        gradeStatus,
        students,
    };
};

export const getMyGrades = async (
    studentId: string,
    query?: { academicYear?: string; semester?: number }
) => {
    const classWhere: any = {};
    if (query?.academicYear) classWhere.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) classWhere.semester = query.semester;

    const allPublishedGrades = await prisma.grade.findMany({
        where: {
            studentId,
            gradeStatus: "PUBLISHED",
        },
        include: {
            class: {
                include: { course: true },
            },
        },
        orderBy: [{ class: { academicYear: "desc" } }, { class: { semester: "desc" } }],
    });

    const filteredGrades = allPublishedGrades.filter((g) => {
        if (query?.academicYear && g.class.academicYear !== query.academicYear) return false;
        if (query?.semester !== undefined && !isNaN(query.semester) && g.class.semester !== query.semester) return false;
        return true;
    });

    const calcGpa = (items: typeof allPublishedGrades) => {
        let weightedSum = 0;
        let creditsSum = 0;
        for (const item of items) {
            if (item.gpa4 !== null && item.gpa4 !== undefined) {
                weightedSum += item.gpa4 * item.class.course.credits;
                creditsSum += item.class.course.credits;
            }
        }
        return creditsSum > 0 ? Math.round((weightedSum / creditsSum) * 100) / 100 : 0;
    };

    const totalAccumulatedCredits = allPublishedGrades
        .filter((g) => g.isPassed)
        .reduce((sum, g) => sum + g.class.course.credits, 0);

    return {
        semesterGpa: calcGpa(filteredGrades),
        cumulativeGpa: calcGpa(allPublishedGrades),
        totalAccumulatedCredits,
        grades: filteredGrades.map((g) => ({
            gradeId: g.id,
            classId: g.classId,
            classCode: g.class.code,
            academicYear: g.class.academicYear,
            semester: g.class.semester,
            course: {
                id: g.class.course.id,
                code: g.class.course.code,
                name: g.class.course.name,
                credits: g.class.course.credits,
            },
            processScore: g.processScore,
            midtermScore: g.midtermScore,
            finalScore: g.finalScore,
            totalScore: g.totalScore,
            letterGrade: g.letterGrade,
            gpa4: g.gpa4,
            isPassed: g.isPassed,
            publishedAt: g.publishedAt,
        })),
    };
};

export const enterGrades = async (
    classId: string,
    studentId: string,
    data: { processScore?: number; midtermScore?: number; finalScore?: number },
    teacherId?: string
) => {
    const classRecord = await prisma.class.findUnique({ where: { id: classId } });
    if (!classRecord) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    if (teacherId && classRecord.teacherId !== teacherId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải giảng viên phụ trách lớp học phần này.");
    }

    const enrolled = await prisma.classStudent.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });
    if (!enrolled || enrolled.registrationStatus !== "ENROLLED") {
        throw new AppError(400, "STUDENT_NOT_IN_CLASS", "Sinh viên không thuộc danh sách lớp học phần này.");
    }

    const existing = await prisma.grade.findUnique({
        where: { classId_studentId: { classId, studentId } },
    });
    if (existing && (existing.isLocked || existing.gradeStatus !== "DRAFT")) {
        throw new AppError(400, "GRADE_LOCKED", "Bảng điểm đã bị khóa hoặc đã công bố, giảng viên không thể chỉnh sửa.");
    }

    const absenceRates = await getClassAbsenceRates(classId);
    const absenceRate = absenceRates.get(studentId) ?? 0;
    const isExamBanned = absenceRate > MAX_ABSENCE_RATE;

    if (isExamBanned && data.finalScore !== undefined && data.finalScore > 0) {
        throw new AppError(
            400,
            "STUDENT_EXAM_BANNED",
            `Sinh viên bị cấm thi (vắng ${absenceRate}% > ${MAX_ABSENCE_RATE}%), không thể nhập điểm thi cuối kỳ > 0.`
        );
    }

    const processScore = data.processScore !== undefined ? data.processScore : existing?.processScore ?? null;
    const midtermScore = data.midtermScore !== undefined ? data.midtermScore : existing?.midtermScore ?? null;
    const finalScore = isExamBanned
        ? 0
        : data.finalScore !== undefined
        ? data.finalScore
        : existing?.finalScore ?? null;

    const weights = resolveClassWeights(classRecord.syllabus);

    let computed: { totalScore: number | null; letterGrade: string | null; gpa4: number | null; isPassed: boolean | null } = {
        totalScore: null,
        letterGrade: null,
        gpa4: null,
        isPassed: null,
    };

    if (processScore !== null && midtermScore !== null && finalScore !== null) {
        const raw =
            processScore * weights.processWeight +
            midtermScore * weights.midtermWeight +
            finalScore * weights.finalWeight;
        computed = convertScoreToGradeScale(raw);
    }

    return prisma.grade.upsert({
        where: { classId_studentId: { classId, studentId } },
        update: {
            processScore,
            midtermScore,
            finalScore,
            totalScore: computed.totalScore,
            letterGrade: computed.letterGrade,
            gpa4: computed.gpa4,
            isPassed: computed.isPassed,
        },
        create: {
            classId,
            studentId,
            processScore,
            midtermScore,
            finalScore,
            totalScore: computed.totalScore,
            letterGrade: computed.letterGrade,
            gpa4: computed.gpa4,
            isPassed: computed.isPassed,
            gradeStatus: "DRAFT",
        },
    });
};

export const lockClassGrades = async (classId: string, teacherId: string) => {
    const cls = await prisma.class.findUnique({ where: { id: classId } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    if (cls.teacherId !== teacherId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không phải giảng viên phụ trách lớp học phần này.");
    }

    const gradesCount = await prisma.grade.count({ where: { classId } });
    if (gradesCount === 0) {
        throw new AppError(400, "NO_GRADES_TO_LOCK", "Chưa có dữ liệu điểm nào để chốt khóa.");
    }

    const updated = await prisma.grade.updateMany({
        where: { classId, gradeStatus: "DRAFT" },
        data: { gradeStatus: "LOCKED", isLocked: true },
    });

    return { lockedCount: updated.count };
};

export const publishClassGrades = async (classId: string) => {
    const cls = await prisma.class.findUnique({ where: { id: classId } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");

    const gradesCount = await prisma.grade.count({ where: { classId } });
    if (gradesCount === 0) {
        throw new AppError(400, "NO_GRADES_TO_PUBLISH", "Lớp học phần chưa có điểm để công bố.");
    }

    const updated = await prisma.grade.updateMany({
        where: { classId, gradeStatus: { in: ["DRAFT", "LOCKED"] } },
        data: {
            gradeStatus: "PUBLISHED",
            isLocked: true,
            publishedAt: new Date(),
        },
    });

    return { publishedCount: updated.count };
};

export const adminEditGrades = async (classId: string, studentId: string, data: any, adminUserId: string) => {
    const cls = await prisma.class.findUnique({ where: { id: classId } });
    if (!cls) throw new AppError(404, "CLASS_NOT_FOUND", "Không tìm thấy lớp học phần.");
    const weights = resolveClassWeights(cls.syllabus);

    return prisma.$transaction(async (tx) => {
        const existingGrade = await tx.grade.findUnique({
            where: { classId_studentId: { classId, studentId } },
        });

        if (!existingGrade) {
            throw new AppError(404, "GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm của sinh viên trong lớp này.");
        }

        let newTotalScore = existingGrade.totalScore;
        let newLetterGrade = existingGrade.letterGrade;
        let newGpa4 = existingGrade.gpa4;
        let newIsPassed = existingGrade.isPassed;

        const processScore = data.processScore ?? existingGrade.processScore;
        const midtermScore = data.midtermScore ?? existingGrade.midtermScore;
        const finalScore = data.finalScore ?? existingGrade.finalScore;

        if (processScore !== null && midtermScore !== null && finalScore !== null) {
            const raw =
                processScore * weights.processWeight +
                midtermScore * weights.midtermWeight +
                finalScore * weights.finalWeight;
            const scale = convertScoreToGradeScale(raw);
            newTotalScore = scale.totalScore;
            newLetterGrade = scale.letterGrade;
            newGpa4 = scale.gpa4;
            newIsPassed = scale.isPassed;
        }

        const updated = await tx.grade.update({
            where: { id: existingGrade.id },
            data: {
                processScore: data.processScore,
                midtermScore: data.midtermScore,
                finalScore: data.finalScore,
                totalScore: newTotalScore,
                letterGrade: newLetterGrade,
                gpa4: newGpa4,
                isPassed: newIsPassed,
            },
        });

        await tx.gradeAuditLog.create({
            data: {
                gradeId: existingGrade.id,
                modifiedById: adminUserId,
                oldProcessScore: existingGrade.processScore,
                newProcessScore: data.processScore,
                oldMidtermScore: existingGrade.midtermScore,
                newMidtermScore: data.midtermScore,
                oldFinalScore: existingGrade.finalScore,
                newFinalScore: data.finalScore,
                reason: data.reason,
            },
        });

        return updated;
    });
};

export const createQuestion = async (data: any) => {
    return prisma.questionBank.create({ data });
};

export const getQuestionsByCourse = async (courseId: string) => {
    return prisma.questionBank.findMany({
        where: { courseId },
        orderBy: { createdAt: "desc" },
    });
};

export const submitRescoreRequest = async (studentId: string, gradeId: string, reason: string) => {
    const grade = await prisma.grade.findUnique({ where: { id: gradeId } });
    if (!grade) throw new AppError(404, "GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm.");
    if (grade.studentId !== studentId) throw new AppError(403, "FORBIDDEN", "Bạn không có quyền phúc khảo điểm của sinh viên khác.");
    if (grade.gradeStatus !== "PUBLISHED") {
        throw new AppError(400, "GRADE_NOT_PUBLISHED", "Chỉ được gửi yêu cầu phúc khảo sau khi điểm đã được công bố chính thức.");
    }

    return prisma.rescoreRequest.create({
        data: {
            studentId,
            gradeId,
            reason,
            status: "PENDING",
        },
    });
};

export const getRescoreRequests = async (user: { role: string; studentId?: string; teacherId?: string }) => {
    const where: any = {};
    if (user.role === "STUDENT") {
        if (!user.studentId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ sinh viên.");
        where.studentId = user.studentId;
    } else if (user.role === "TEACHER") {
        if (!user.teacherId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ giảng viên.");
        where.grade = { class: { teacherId: user.teacherId } };
    }

    return prisma.rescoreRequest.findMany({
        where,
        include: {
            student: { include: { user: { include: { profile: true } } } },
            grade: { include: { class: { include: { course: true } } } },
        },
        orderBy: { createdAt: "desc" },
    });
};

export const resolveRescoreRequest = async (
    requestId: string,
    adminUserId: string,
    data: { status: "APPROVED" | "REJECTED"; newScore?: number; resolutionNote: string }
) => {
    const reqRecord = await prisma.rescoreRequest.findUnique({
        where: { id: requestId },
        include: { grade: { include: { class: true } } },
    });
    if (!reqRecord) throw new AppError(404, "RESCORE_REQUEST_NOT_FOUND", "Không tìm thấy đơn phúc khảo.");

    return prisma.$transaction(async (tx) => {
        if (data.status === "APPROVED" && data.newScore !== undefined) {
            const g = reqRecord.grade;
            const weights = resolveClassWeights(g.class.syllabus);
            const processScore = g.processScore ?? 0;
            const midtermScore = g.midtermScore ?? 0;
            const finalScore = data.newScore;

            const raw =
                processScore * weights.processWeight +
                midtermScore * weights.midtermWeight +
                finalScore * weights.finalWeight;
            const scale = convertScoreToGradeScale(raw);

            await tx.grade.update({
                where: { id: g.id },
                data: {
                    finalScore,
                    totalScore: scale.totalScore,
                    letterGrade: scale.letterGrade,
                    gpa4: scale.gpa4,
                    isPassed: scale.isPassed,
                },
            });

            await tx.gradeAuditLog.create({
                data: {
                    gradeId: g.id,
                    modifiedById: adminUserId,
                    oldProcessScore: g.processScore,
                    newProcessScore: g.processScore,
                    oldMidtermScore: g.midtermScore,
                    newMidtermScore: g.midtermScore,
                    oldFinalScore: g.finalScore,
                    newFinalScore: finalScore,
                    reason: `Phúc khảo (${requestId}): ${data.resolutionNote}`,
                },
            });
        }

        return tx.rescoreRequest.update({
            where: { id: requestId },
            data: {
                status: data.status,
                newScore: data.newScore,
                resolutionNote: data.resolutionNote,
            },
            include: {
                grade: { include: { class: { include: { course: true } } } },
                student: { include: { user: { include: { profile: true } } } },
            },
        });
    });
};
