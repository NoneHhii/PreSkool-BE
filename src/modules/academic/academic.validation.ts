import z from "zod";

export const createFacultySchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    description: z.string().optional(),
});

export const updateFacultyLeadershipSchema = z.object({
    deanId: z.string().uuid().nullable().optional(),
    viceDeanId: z.string().uuid().nullable().optional(),
});

export const createDepartmentSchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    description: z.string().optional(),
    facultyId: z.string().uuid(),
    headId: z.string().uuid().nullable().optional(),
});

export const updateDepartmentSchema = z.object({
    code: z.string().min(2).optional(),
    name: z.string().min(2).optional(),
    description: z.string().nullable().optional(),
    facultyId: z.string().uuid().optional(),
});

export const assignDepartmentHeadSchema = z.object({
    headId: z.string().uuid().nullable(),
});

export const createMajorSchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    facultyId: z.string().uuid(),
});

export const createCourseSchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    credits: z.number().int().min(1),
    theoryCredits: z.number().int().min(0).optional(),
    practiceCredits: z.number().int().min(0).optional(),
    description: z.string().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    prerequisites: z.array(z.string().uuid()).optional(),
});

export const updateCourseSchema = z.object({
    code: z.string().min(2).optional(),
    name: z.string().min(2).optional(),
    credits: z.number().int().min(1).optional(),
    theoryCredits: z.number().int().min(0).optional(),
    practiceCredits: z.number().int().min(0).optional(),
    description: z.string().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    prerequisites: z.array(z.string().uuid()).optional(),
});

export const updateTeacherSchema = z.object({
    facultyId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    academicDegree: z.enum(["BACHELOR", "MASTER", "PHD", "ASSOC_PROF", "PROFESSOR"]).optional(),
    position: z.enum(["LECTURER", "HEAD_OF_DEPARTMENT", "VICE_DEAN", "DEAN"]).optional(),
    contractType: z.enum(["FULL_TIME", "VISITING"]).optional(),
    maxTeachingHours: z.number().int().min(1).optional(),
    specialization: z.string().nullable().optional(),
    status: z.string().optional(),
    fullName: z.string().min(2).optional(),
    phone: z.string().nullable().optional(),
});

export const updateTeacherQualifiedCoursesSchema = z.object({
    courseIds: z.array(z.string().uuid()),
});

export const assignClassesDepartmentSchema = z.object({
    classIds: z.array(z.string().uuid()).min(1),
    departmentId: z.string().uuid(),
});

export const autoAssignTeachersSchema = z.object({
    academicYear: z.string().optional(),
    semester: z.number().int().min(1).max(3).optional(),
    departmentId: z.string().uuid().optional(),
});

export const departmentBulkAssignSchema = z.object({
    assignments: z.array(z.object({
        classId: z.string().uuid(),
        teacherId: z.string().uuid(),
    })).min(1),
});

export const submitApprovalSchema = z.object({
    classIds: z.array(z.string().uuid()).optional(),
    academicYear: z.string().optional(),
    semester: z.number().int().min(1).max(3).optional(),
});

export const facultyApprovePlansSchema = z.object({
    classIds: z.array(z.string().uuid()).optional(),
    departmentId: z.string().uuid().optional(),
    academicYear: z.string().optional(),
    semester: z.number().int().min(1).max(3).optional(),
});

export const facultyRejectPlansSchema = z.object({
    classIds: z.array(z.string().uuid()).min(1),
    reason: z.string().min(3),
});

export const autoAssignClassesSchema = z.object({
    courseId: z.string().uuid(),
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    studentIds: z.array(z.string().uuid()).min(1),
    numberOfClasses: z.number().int().min(1),
    teacherId: z.string().uuid().optional(),
});

export const createHomeroomClassSchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    majorId: z.string().uuid(),
    cohort: z.string().min(1),
    advisorId: z.string().uuid().optional(),
});

export const assignHomeroomSchema = z.object({
    homeroomClassId: z.string().uuid(),
});

export const createClassSchema = z.object({
    code: z.string().min(2),
    courseId: z.string().uuid(),
    teacherId: z.string().uuid().optional(),
    departmentId: z.string().uuid().optional(),
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    maxCapacity: z.number().int().min(10).optional(),
    splitPracticeGroups: z.boolean().optional(),
});

export const configurePracticeGroupsSchema = z.object({
    groups: z.array(z.object({
        groupNumber: z.number().int().min(1).max(10),
        code: z.string().min(1).optional(),
        name: z.string().min(2).optional(),
        maxCapacity: z.number().int().min(5).optional(),
        teacherId: z.string().uuid().nullable().optional(),
    })).min(1).optional(),
});

export const assignStudentsSchema = z.object({
    studentIds: z.array(z.string().uuid()).min(1),
});

export const addScheduleSchema = z.object({
    classId: z.string().uuid(),
    date: z.string(), // ISO date string
    shift: z.string().min(1),
    room: z.string().min(1),
    type: z.enum(["OFFLINE", "ONLINE", "EXAM"]).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED", "RESCHEDULED", "MAKEUP"]).optional(),
    sessionType: z.enum(["THEORY", "PRACTICE"]).optional(),
    practiceGroupId: z.string().uuid().nullable().optional(),
    autoCreateTeamsMeeting: z.boolean().optional(),
});

export const markAttendanceSchema = z.object({
    scheduleId: z.string().uuid(),
    studentId: z.string().uuid(),
    status: z.enum(["PRESENT", "ABSENT", "EXCUSED", "LATE"]),
    notes: z.string().optional(),
});

export const batchAttendanceSchema = z.object({
    scheduleId: z.string().uuid(),
    records: z.array(z.object({
        studentId: z.string().uuid(),
        status: z.enum(["PRESENT", "ABSENT", "EXCUSED", "LATE"]),
        notes: z.string().optional(),
    })).min(1),
});

export const autoAssignHomeroomsSchema = z.object({
    majorId: z.string().uuid(),
    cohort: z.string().min(1),
    studentIds: z.array(z.string().uuid()).min(1),
    numberOfClasses: z.number().int().min(1),
    prefix: z.string().min(2),
    suffix: z.string().optional(),
});

export const addBulkScheduleSchema = z.object({
    classId: z.string().uuid(),
    startDate: z.string(), // YYYY-MM-DD
    endDate: z.string(), // YYYY-MM-DD
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
    shift: z.string().min(1),
    room: z.string().min(1),
    type: z.enum(["OFFLINE", "ONLINE", "EXAM"]).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED", "RESCHEDULED", "MAKEUP"]).optional(),
    sessionType: z.enum(["THEORY", "PRACTICE"]).optional(),
    practiceGroupId: z.string().uuid().nullable().optional(),
});

export const upsertCurriculumSchema = z.object({
    majorId: z.string().uuid(),
    cohort: z.string().min(1),
    name: z.string().min(2),
    allowOverwrite: z.boolean().optional(),
    courses: z.array(z.object({
        courseId: z.string().uuid(),
        semester: z.number().int().min(1).max(12),
        isRequired: z.boolean().default(true),
        electiveGroupName: z.string().optional(),
    })).min(1),
    electiveGroups: z.array(z.object({
        name: z.string().min(1),
        minCredits: z.number().int().min(1),
        courseIds: z.array(z.string().uuid()),
    })).optional(),
});

export const createTermSchema = z.object({
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    name: z.string().optional(),
    startDate: z.string().min(4),
    endDate: z.string().min(4),
    phase: z.enum(["PLANNING", "REGISTRATION", "ADD_DROP", "IN_PROGRESS", "EXAM", "GRADING", "CLOSED"]).optional(),
    isCurrent: z.boolean().optional(),
});

export const activateTermSchema = z.object({
    phase: z.enum(["PLANNING", "REGISTRATION", "ADD_DROP", "IN_PROGRESS", "EXAM", "GRADING", "CLOSED"]).optional(),
});

export const createRoomSchema = z.object({
    code: z.string().min(2),
    name: z.string().min(2),
    building: z.string().optional(),
    capacity: z.number().int().min(1).default(60),
    roomType: z.enum(["LECTURE", "LAB", "COMPUTER", "AUDITORIUM", "ONLINE"]).default("LECTURE"),
    isActive: z.boolean().default(true),
});

export const updateRoomSchema = createRoomSchema.partial();

export const updateFacultySchema = z.object({
    code: z.string().min(2).optional(),
    name: z.string().min(2).optional(),
    description: z.string().nullable().optional(),
});

export const updateMajorSchema = z.object({
    code: z.string().min(2).optional(),
    name: z.string().min(2).optional(),
    facultyId: z.string().uuid().optional(),
});

export const updateHomeroomSchema = z.object({
    code: z.string().min(2).optional(),
    name: z.string().min(2).optional(),
    cohort: z.string().min(1).optional(),
    majorId: z.string().uuid().optional(),
    advisorId: z.string().uuid().nullable().optional(),
});

export const cloneCurriculumSchema = z.object({
    targetMajorId: z.string().uuid().optional(),
    targetCohort: z.string().min(1),
    name: z.string().min(2),
});

export const updateClassSchema = z.object({
    code: z.string().min(2).optional(),
    teacherId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    minCapacity: z.number().int().min(1).optional(),
    maxCapacity: z.number().int().min(1).optional(),
    status: z.enum(["PENDING", "OPEN", "CONFIRMED", "CLOSED", "CANCELLED", "COMPLETED"]).optional(),
    forceOverride: z.boolean().optional(),
});

export const cancelLowEnrollmentSchema = z.object({
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
    dryRun: z.boolean().optional(),
});

export const updatePracticeGroupSchema = z.object({
    teacherId: z.string().uuid().nullable().optional(),
    maxCapacity: z.number().int().min(1).optional(),
    name: z.string().min(2).optional(),
});

export const reviewRescheduleSchema = z.object({
    status: z.enum(["APPROVED", "REJECTED"]),
    newRoom: z.string().optional(),
    reviewNote: z.string().optional(),
});

export const evaluateStandingSchema = z.object({
    academicYear: z.string().min(4),
    semester: z.number().int().min(1).max(3),
});
