import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import {
  AcademicDegree,
  AssignmentApprovalStatus,
  ContractType,
  TeacherPosition,
} from "@prisma/client";
import prisma from "../src/config/prisma.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface MasterData {
  faculties: Array<{ code: string; name: string; description: string }>;
  departments: Array<{
    code: string;
    name: string;
    facultyCode: string;
    description: string;
  }>;
  courses: Array<{
    code: string;
    name: string;
    credits: number;
    departmentCode: string;
    description: string;
  }>;
  curriculumTemplatesByFaculty: Record<
    string,
    Array<{ courseCode: string; semester: number; isRequired: boolean }>
  >;
  tuitionConfigs: Array<{
    academicYear: string;
    semester: number;
    majorCode: string | null;
    cohort: string | null;
    pricePerCredit: number;
  }>;
  questionBanks: Array<{
    courseCode: string;
    title: string;
    difficulty: "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";
    chapter: string;
    content: string;
    options: string[];
    answer: string;
  }>;
}

const TEACHER_BOOTSTRAP_RULES: Array<{
  teacherCode: string;
  facultyCode: string;
  deptCode: string;
  degree: AcademicDegree;
  position: TeacherPosition;
  contractType: ContractType;
  maxHours: number;
  qualifiedCourseCodes: string[];
}> = [
  {
    teacherCode: "GV202401",
    facultyCode: "FIT",
    deptCode: "SE",
    degree: "ASSOC_PROF",
    position: "DEAN",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["CS101", "CS102", "IT202", "IT302", "IT303"],
  },
  {
    teacherCode: "GV202402",
    facultyCode: "FIT",
    deptCode: "SE",
    degree: "PHD",
    position: "HEAD_OF_DEPARTMENT",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["CS101", "CS102", "IT202", "IT302", "IT303"],
  },
  {
    teacherCode: "GV202403",
    facultyCode: "FIT",
    deptCode: "IS",
    degree: "PHD",
    position: "HEAD_OF_DEPARTMENT",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["IT201", "IT301", "IT304", "IT305", "MATH101", "MATH102"],
  },
  {
    teacherCode: "GV202404",
    facultyCode: "FBA",
    deptCode: "EC",
    degree: "PHD",
    position: "DEAN",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["EC101", "EC201", "EC202", "BUS101", "MKT101"],
  },
  {
    teacherCode: "GV202405",
    facultyCode: "FBA",
    deptCode: "BA_MKT",
    degree: "MASTER",
    position: "HEAD_OF_DEPARTMENT",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["BUS101", "BUS201", "MKT101", "POL101", "LAW101"],
  },
  {
    teacherCode: "GV202406",
    facultyCode: "FBA",
    deptCode: "EC",
    degree: "MASTER",
    position: "HEAD_OF_DEPARTMENT",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["EC101", "EC201", "EC202"],
  },
  {
    teacherCode: "GV202407",
    facultyCode: "FLA",
    deptCode: "ENG",
    degree: "MASTER",
    position: "DEAN",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["ENG101", "ENG102", "ENG201"],
  },
  {
    teacherCode: "GV202408",
    facultyCode: "FLA",
    deptCode: "ENG",
    degree: "MASTER",
    position: "HEAD_OF_DEPARTMENT",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["ENG101", "ENG102", "ENG201"],
  },
  {
    teacherCode: "GV202409",
    facultyCode: "FAF",
    deptCode: "AF",
    degree: "PHD",
    position: "DEAN",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["AF101", "AF201", "BUS101"],
  },
  {
    teacherCode: "GV202410",
    facultyCode: "FEE",
    deptCode: "EE",
    degree: "PHD",
    position: "DEAN",
    contractType: "FULL_TIME",
    maxHours: 270,
    qualifiedCourseCodes: ["EE101", "EE201", "MATH101", "MATH102"],
  },
];

function inferFacultyCodeFromMajor(majorCode: string): string {
  if (majorCode.startsWith("748")) return "FIT";
  if (majorCode.startsWith("73401")) return "FBA";
  if (majorCode.startsWith("73402") || majorCode.startsWith("73403")) return "FAF";
  if (majorCode.startsWith("751") || majorCode.startsWith("752")) return "FEE";
  if (majorCode.startsWith("722")) return "FLA";
  return "FIT";
}

function buildWeeklyDates(
  startDateStr: string,
  endDateStr: string,
  targetDayOfWeek: number
): Date[] {
  const result: Date[] = [];
  const cur = new Date(`${startDateStr}T00:00:00.000Z`);
  const end = new Date(`${endDateStr}T00:00:00.000Z`);
  while (cur <= end) {
    if (cur.getUTCDay() === targetDayOfWeek) {
      result.push(new Date(cur));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

export async function runAcademicGenerator() {
  console.log("=== [LAYER 1-4] Running Academic & Curriculum Generator ===");

  const masterPath = path.join(__dirname, "01_masterData.json");
  const masterData: MasterData = JSON.parse(fs.readFileSync(masterPath, "utf-8"));

  // ---------------------------------------------------------------------------
  // LAYER 1: Faculties & Departments
  // ---------------------------------------------------------------------------
  const facultyByCode = new Map<string, { id: string; code: string; deanId: string | null }>();
  for (const f of masterData.faculties) {
    const upserted = await prisma.faculty.upsert({
      where: { code: f.code },
      update: { name: f.name, description: f.description },
      create: { code: f.code, name: f.name, description: f.description },
    });
    facultyByCode.set(f.code, { id: upserted.id, code: upserted.code, deanId: upserted.deanId });
  }

  const deptByCode = new Map<string, { id: string; code: string; facultyId: string }>();
  for (const d of masterData.departments) {
    const fac = facultyByCode.get(d.facultyCode);
    if (!fac) continue;
    const upserted = await prisma.department.upsert({
      where: { code: d.code },
      update: { name: d.name, facultyId: fac.id, description: d.description },
      create: { code: d.code, name: d.name, facultyId: fac.id, description: d.description },
    });
    deptByCode.set(d.code, { id: upserted.id, code: upserted.code, facultyId: upserted.facultyId });
  }

  // ---------------------------------------------------------------------------
  // LAYER 2: Majors, Courses, Curriculums, TuitionConfigs, QuestionBanks
  // ---------------------------------------------------------------------------
  const majors = await prisma.major.findMany({ include: { faculty: true } });
  const majorByCode = new Map(majors.map((m) => [m.code, m]));

  for (const m of majors) {
    if (!m.facultyId) {
      const facCode = inferFacultyCodeFromMajor(m.code);
      const fac = facultyByCode.get(facCode);
      if (fac) {
        await prisma.major.update({ where: { id: m.id }, data: { facultyId: fac.id } });
        m.facultyId = fac.id;
      }
    }
  }

  const courseByCode = new Map<string, { id: string; code: string; credits: number; departmentId: string | null }>();
  for (const c of masterData.courses) {
    const dept = deptByCode.get(c.departmentCode);
    const upserted = await prisma.course.upsert({
      where: { code: c.code },
      update: {
        name: c.name,
        credits: c.credits,
        description: c.description,
        ...(dept ? { departmentId: dept.id } : {}),
      },
      create: {
        code: c.code,
        name: c.name,
        credits: c.credits,
        description: c.description,
        departmentId: dept?.id ?? null,
      },
    });
    courseByCode.set(upserted.code, upserted);
  }

  const allDbCourses = await prisma.course.findMany();
  for (const c of allDbCourses) {
    if (!courseByCode.has(c.code)) {
      courseByCode.set(c.code, c);
    }
  }

  // Ensure Curriculums & populate CurriculumCourse (semesters 1..4) idempotently
  const existingCurriculums = await prisma.curriculum.findMany({
    include: { major: { include: { faculty: true } } },
  });

  // Also ensure every major with enrolled students has at least cohort "1" if missing
  const currKeySet = new Set(existingCurriculums.map((c) => `${c.majorId}|${c.cohort}`));
  for (const m of majors) {
    if (!currKeySet.has(`${m.id}|1`)) {
      const created = await prisma.curriculum.create({
        data: {
          majorId: m.id,
          cohort: "1",
          name: `Khung chương trình ${m.name} - Khóa 1`,
        },
        include: { major: { include: { faculty: true } } },
      });
      existingCurriculums.push(created);
      currKeySet.add(`${m.id}|1`);
    }
  }

  const curriculumCourseRows: Array<{
    curriculumId: string;
    courseId: string;
    semester: number;
    isRequired: boolean;
  }> = [];

  for (const curr of existingCurriculums) {
    const facCode =
      curr.major?.faculty?.code || inferFacultyCodeFromMajor(curr.major?.code || "7480201");
    const template =
      masterData.curriculumTemplatesByFaculty[facCode] ||
      masterData.curriculumTemplatesByFaculty.FIT;

    for (const item of template) {
      const course = courseByCode.get(item.courseCode);
      if (!course) continue;
      curriculumCourseRows.push({
        curriculumId: curr.id,
        courseId: course.id,
        semester: item.semester,
        isRequired: item.isRequired,
      });
    }
  }

  let curriculumCoursesInserted = 0;
  if (curriculumCourseRows.length > 0) {
    const res = await prisma.curriculumCourse.createMany({
      data: curriculumCourseRows,
      skipDuplicates: true,
    });
    curriculumCoursesInserted = res.count;
  }

  // TuitionFeeConfig
  const existingTuition = await prisma.tuitionFeeConfig.findMany();
  const tuitionKey = (y: string, s: number, mId: string | null, co: string | null) =>
    `${y}|${s}|${mId || "ALL"}|${co || "ALL"}`;
  const existingTuitionKeys = new Set(
    existingTuition.map((t) => tuitionKey(t.academicYear, t.semester, t.majorId, t.cohort))
  );

  const tuitionToInsert: Array<{
    academicYear: string;
    semester: number;
    majorId: string | null;
    cohort: string | null;
    pricePerCredit: number;
  }> = [];

  for (const tc of masterData.tuitionConfigs) {
    const majorId = tc.majorCode ? majorByCode.get(tc.majorCode)?.id ?? null : null;
    if (tc.majorCode && !majorId) continue;
    const key = tuitionKey(tc.academicYear, tc.semester, majorId, tc.cohort);
    if (!existingTuitionKeys.has(key)) {
      existingTuitionKeys.add(key);
      tuitionToInsert.push({
        academicYear: tc.academicYear,
        semester: tc.semester,
        majorId,
        cohort: tc.cohort,
        pricePerCredit: tc.pricePerCredit,
      });
    }
  }
  if (tuitionToInsert.length > 0) {
    await prisma.tuitionFeeConfig.createMany({ data: tuitionToInsert });
  }

  // QuestionBanks
  const existingQB = await prisma.questionBank.findMany({
    select: { courseId: true, title: true },
  });
  const qbKeys = new Set(existingQB.map((q) => `${q.courseId}|${q.title}`));
  const qbToInsert: Array<{
    courseId: string;
    title: string;
    type: "MULTIPLE_CHOICE";
    lmsType: "SINGLE_CHOICE";
    difficulty: "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";
    chapter: string;
    content: string;
    options: string[];
    answer: string;
  }> = [];

  for (const q of masterData.questionBanks) {
    const course = courseByCode.get(q.courseCode);
    if (!course) continue;
    const key = `${course.id}|${q.title}`;
    if (!qbKeys.has(key)) {
      qbKeys.add(key);
      qbToInsert.push({
        courseId: course.id,
        title: q.title,
        type: "MULTIPLE_CHOICE",
        lmsType: "SINGLE_CHOICE",
        difficulty: q.difficulty,
        chapter: q.chapter,
        content: q.content,
        options: q.options,
        answer: q.answer,
      });
    }
  }
  if (qbToInsert.length > 0) {
    await prisma.questionBank.createMany({ data: qbToInsert });
  }

  // ---------------------------------------------------------------------------
  // LAYER 3: Teachers, Leadership & QualifiedCourses
  // ---------------------------------------------------------------------------
  const teachers = await prisma.teacher.findMany({ orderBy: { teacherCode: "asc" } });
  const teacherByCode = new Map(teachers.map((t) => [t.teacherCode, t]));
  const qualRows: Array<{ teacherId: string; courseId: string }> = [];

  for (const rule of TEACHER_BOOTSTRAP_RULES) {
    const teacher = teacherByCode.get(rule.teacherCode);
    if (!teacher) continue;

    const fac = facultyByCode.get(rule.facultyCode);
    const dept = deptByCode.get(rule.deptCode);

    if (!teacher.departmentId || !teacher.facultyId) {
      await prisma.teacher.update({
        where: { id: teacher.id },
        data: {
          facultyId: teacher.facultyId || fac?.id || null,
          departmentId: teacher.departmentId || dept?.id || null,
          academicDegree: teacher.academicDegree || rule.degree,
          position: teacher.position || rule.position,
          contractType: teacher.contractType || rule.contractType,
          maxTeachingHours: teacher.maxTeachingHours || rule.maxHours,
        },
      });
      teacher.facultyId = teacher.facultyId || fac?.id || null;
      teacher.departmentId = teacher.departmentId || dept?.id || null;
      teacher.position = teacher.position || rule.position;
    }

    if (rule.position === "HEAD_OF_DEPARTMENT" && dept) {
      const alreadyHead = await prisma.department.findFirst({
        where: { headId: teacher.id },
        select: { id: true },
      });
      if (!alreadyHead) {
        await prisma.department.updateMany({
          where: { id: dept.id, headId: null },
          data: { headId: teacher.id },
        });
      }
    }
    if (rule.position === "DEAN" && fac) {
      const alreadyDean = await prisma.faculty.findFirst({
        where: { deanId: teacher.id },
        select: { id: true },
      });
      if (!alreadyDean) {
        await prisma.faculty.updateMany({
          where: { id: fac.id, deanId: null },
          data: { deanId: teacher.id },
        });
      }
      if (!fac.deanId) fac.deanId = teacher.id;
    }

    for (const cCode of rule.qualifiedCourseCodes) {
      const course = courseByCode.get(cCode);
      if (course) {
        qualRows.push({ teacherId: teacher.id, courseId: course.id });
      }
    }
  }

  // Fallback: ensure AF and EE departments also have a headId if teacher is not already heading another department
  for (const rule of TEACHER_BOOTSTRAP_RULES) {
    const teacher = teacherByCode.get(rule.teacherCode);
    const dept = deptByCode.get(rule.deptCode);
    if (teacher && dept && (rule.deptCode === "AF" || rule.deptCode === "EE")) {
      const alreadyHead = await prisma.department.findFirst({
        where: { headId: teacher.id },
        select: { id: true },
      });
      if (!alreadyHead) {
        await prisma.department.updateMany({
          where: { id: dept.id, headId: null },
          data: { headId: teacher.id },
        });
      }
    }
  }

  if (qualRows.length > 0) {
    await prisma.teacherQualifiedCourse.createMany({
      data: qualRows,
      skipDuplicates: true,
    });
  }

  // Reload faculty deans + teacher qualifications for class assignment
  const refreshedFaculties = await prisma.faculty.findMany();
  const deanByFacultyId = new Map<string, string>();
  let fallbackDeanId: string | null = teachers[0]?.id ?? null;
  for (const f of refreshedFaculties) {
    if (f.deanId) {
      deanByFacultyId.set(f.id, f.deanId);
      if (!fallbackDeanId) fallbackDeanId = f.deanId;
    }
  }

  const allQualifications = await prisma.teacherQualifiedCourse.findMany();
  const qualifiedTeachersByCourseId = new Map<string, string[]>();
  for (const q of allQualifications) {
    const arr = qualifiedTeachersByCourseId.get(q.courseId) || [];
    arr.push(q.teacherId);
    qualifiedTeachersByCourseId.set(q.courseId, arr);
  }

  const refreshedDepts = await prisma.department.findMany();
  const deptFacultyMap = new Map(refreshedDepts.map((d) => [d.id, d.facultyId]));

  // ---------------------------------------------------------------------------
  // LAYER 4: Course Classes Assignment, Approval, Elective Open Classes & RegistrationPeriod
  // ---------------------------------------------------------------------------
  const student26122008 = await prisma.student.findUnique({
    where: { studentCode: "26122008" },
    include: { classes: { select: { classId: true } } },
  });
  const priorityClassIds = new Set(
    student26122008?.classes.map((e) => e.classId) ?? []
  );

  const existingClasses = await prisma.class.findMany({
    include: { course: true },
    orderBy: { code: "asc" },
  });

  const teacherLoad = new Map<string, number>();
  for (const t of teachers) teacherLoad.set(t.id, 0);
  for (const cls of existingClasses) {
    if (cls.teacherId) {
      teacherLoad.set(cls.teacherId, (teacherLoad.get(cls.teacherId) || 0) + 1);
    }
  }

  const pickTeacherForClass = (courseId: string, departmentId: string | null): string | null => {
    const qualifiedIds = qualifiedTeachersByCourseId.get(courseId) || [];
    let candidates = teachers.filter((t) => qualifiedIds.includes(t.id));
    if (candidates.length === 0 && departmentId) {
      candidates = teachers.filter((t) => t.departmentId === departmentId);
    }
    if (candidates.length === 0) candidates = teachers;
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => (teacherLoad.get(a.id) || 0) - (teacherLoad.get(b.id) || 0));
    const chosen = candidates[0];
    teacherLoad.set(chosen.id, (teacherLoad.get(chosen.id) || 0) + 1);
    return chosen.id;
  };

  let approvedClassCount = existingClasses.filter((c) => c.assignmentStatus === "APPROVED").length;
  let workflowLeftovers = 0; // Keep ~9 non-priority classes in UNASSIGNED/DRAFT/PENDING_DEAN for approval flow demo

  // Process priority classes first so student 26122008 always gets APPROVED classes
  const sortedClasses = [...existingClasses].sort((a, b) => {
    const aP = priorityClassIds.has(a.id) ? 0 : 1;
    const bP = priorityClassIds.has(b.id) ? 0 : 1;
    return aP - bP;
  });

  const now = new Date();
  for (const cls of sortedClasses) {
    const resolvedDeptId = cls.departmentId || cls.course.departmentId || null;
    const isPriority = priorityClassIds.has(cls.id);

    // If already APPROVED/PENDING_DEAN/DRAFT/REJECTED and not priority-needing-fix, just ensure departmentId
    if (cls.assignmentStatus !== "UNASSIGNED" && (!isPriority || cls.assignmentStatus === "APPROVED")) {
      if (!cls.departmentId && resolvedDeptId) {
        await prisma.class.update({
          where: { id: cls.id },
          data: { departmentId: resolvedDeptId },
        });
      }
      continue;
    }

    // Leave up to 9 non-priority UNASSIGNED classes in varied workflow states (3 PENDING_DEAN, 3 DRAFT, 3 UNASSIGNED)
    if (!isPriority && workflowLeftovers < 9) {
      workflowLeftovers++;
      const mod = workflowLeftovers % 3;
      const teacherId = mod === 0 ? null : cls.teacherId || pickTeacherForClass(cls.courseId, resolvedDeptId);
      const nextStatus: AssignmentApprovalStatus =
        mod === 1 ? "PENDING_DEAN" : mod === 2 ? "DRAFT" : "UNASSIGNED";

      await prisma.class.update({
        where: { id: cls.id },
        data: {
          departmentId: resolvedDeptId,
          teacherId,
          assignmentStatus: nextStatus,
        },
      });
      continue;
    }

    const assignedTeacherId = cls.teacherId || pickTeacherForClass(cls.courseId, resolvedDeptId);
    const facultyId = resolvedDeptId ? deptFacultyMap.get(resolvedDeptId) : undefined;
    const approverId = (facultyId && deanByFacultyId.get(facultyId)) || fallbackDeanId;

    await prisma.class.update({
      where: { id: cls.id },
      data: {
        departmentId: resolvedDeptId,
        teacherId: assignedTeacherId,
        assignmentStatus: "APPROVED",
        status: cls.status === "PENDING" ? "OPEN" : cls.status,
        approvedById: approverId,
        approvedAt: now,
        rejectionReason: null,
      },
    });
    approvedClassCount++;
  }

  // Create Open Elective Classes for HK1 (2026-2027) so students see un-enrolled classes to register!
  const electiveBlueprints = [
    { code: "IT303_OPEN1", courseCode: "IT303", dow: 5, shift: "Ca 5 (17:45 - 20:15)", room: "A301" },
    { code: "EC201_OPEN1", courseCode: "EC201", dow: 6, shift: "Ca 3 (12:30 - 15:00)", room: "B204" },
    { code: "EC202_OPEN1", courseCode: "EC202", dow: 6, shift: "Ca 4 (15:10 - 17:40)", room: "B205" },
    { code: "ENG201_OPEN1", courseCode: "ENG201", dow: 3, shift: "Ca 5 (17:45 - 20:15)", room: "C102" },
    { code: "IT304_OPEN1", courseCode: "IT304", dow: 4, shift: "Ca 5 (17:45 - 20:15)", room: "A402" },
  ];

  let electivesCreated = 0;
  for (const bp of electiveBlueprints) {
    const exists = await prisma.class.findUnique({ where: { code: bp.code } });
    if (exists) continue;
    const course = courseByCode.get(bp.courseCode);
    if (!course) continue;

    const deptId = course.departmentId;
    const teacherId = pickTeacherForClass(course.id, deptId);
    const facultyId = deptId ? deptFacultyMap.get(deptId) : undefined;
    const approverId = (facultyId && deanByFacultyId.get(facultyId)) || fallbackDeanId;

    const createdClass = await prisma.class.create({
      data: {
        code: bp.code,
        courseId: course.id,
        departmentId: deptId,
        teacherId,
        assignmentStatus: "APPROVED",
        approvedById: approverId,
        approvedAt: now,
        academicYear: "2026-2027",
        semester: 1,
        minCapacity: 15,
        maxCapacity: 60,
        status: "OPEN",
      },
    });

    const dates = buildWeeklyDates("2026-10-12", "2026-12-20", bp.dow);
    if (dates.length > 0) {
      await prisma.schedule.createMany({
        data: dates.map((d) => ({
          classId: createdClass.id,
          date: d,
          shift: bp.shift,
          room: bp.room,
          type: "OFFLINE",
          status: "ACTIVE",
        })),
      });
    }
    electivesCreated++;
  }

  // RegistrationPeriod setup (ensure OPEN period for 2026-2027 HK1 + UPCOMING for HK2)
  const existingPeriods = await prisma.registrationPeriod.findMany({
    where: { academicYear: "2026-2027" },
  });
  const hasHk1Open = existingPeriods.some((p) => p.semester === 1 && p.manualStatus === "OPEN");
  if (!hasHk1Open) {
    const existingHk1 = existingPeriods.find((p) => p.semester === 1);
    if (existingHk1) {
      await prisma.registrationPeriod.update({
        where: { id: existingHk1.id },
        data: { manualStatus: "OPEN" },
      });
    } else {
      await prisma.registrationPeriod.create({
        data: {
          name: "Đợt đăng ký học phần chính thức HK1 (2026-2027)",
          academicYear: "2026-2027",
          semester: 1,
          startTime: new Date("2026-11-25T00:00:00.000Z"),
          endTime: new Date("2026-12-20T23:59:59.000Z"),
          minCredits: 12,
          maxCredits: 24,
          type: "NORMAL",
          manualStatus: "OPEN",
        },
      });
    }
  }

  const hasHk2 = existingPeriods.some((p) => p.semester === 2);
  if (!hasHk2) {
    await prisma.registrationPeriod.create({
      data: {
        name: "Đợt đăng ký học phần HK2 (2026-2027)",
        academicYear: "2026-2027",
        semester: 2,
        startTime: new Date("2027-01-05T00:00:00.000Z"),
        endTime: new Date("2027-01-20T23:59:59.000Z"),
        minCredits: 12,
        maxCredits: 24,
        type: "NORMAL",
        manualStatus: null,
      },
    });
  }

  console.log(
    `[LAYER 1-4 DONE] Faculties: ${facultyByCode.size}, Departments: ${deptByCode.size}, Courses: ${courseByCode.size}, CurriculumCourses added: ${curriculumCoursesInserted}, TuitionConfigs added: ${tuitionToInsert.length}, QuestionBanks added: ${qbToInsert.length}, Approved Classes total: ${approvedClassCount}, Open Electives created: ${electivesCreated}`
  );
}

const isDirectRun =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  runAcademicGenerator()
    .catch((err) => {
      console.error("Error in academic generator:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
