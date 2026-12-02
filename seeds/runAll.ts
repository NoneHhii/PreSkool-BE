import "dotenv/config";
import prisma from "../src/config/prisma.ts";
import { runAcademicGenerator } from "./02_academicGenerator.ts";
import { runOperationalGenerator } from "./03_operationalGenerator.ts";

async function main() {
  const start = Date.now();
  console.log("🚀 Starting PreSkool 5-Layer Relational Seeding...\n");

  await runAcademicGenerator();
  await runOperationalGenerator();

  const [
    faculties,
    departments,
    majors,
    courses,
    curriculums,
    curriculumCourses,
    teachers,
    students,
    classes,
    approvedClasses,
    practiceGroups,
    regPeriods,
    schedules,
    attendances,
    exams,
    grades,
    tuitionConfigs,
    invoices,
    trainingPoints,
    studentRequests,
    questionBanks,
    quizzes,
    teams,
  ] = await Promise.all([
    prisma.faculty.count(),
    prisma.department.count(),
    prisma.major.count(),
    prisma.course.count(),
    prisma.curriculum.count(),
    prisma.curriculumCourse.count(),
    prisma.teacher.count(),
    prisma.student.count(),
    prisma.class.count(),
    prisma.class.count({ where: { assignmentStatus: "APPROVED" } }),
    prisma.classPracticeGroup.count(),
    prisma.registrationPeriod.count(),
    prisma.schedule.count(),
    prisma.attendance.count(),
    prisma.exam.count(),
    prisma.grade.count(),
    prisma.tuitionFeeConfig.count(),
    prisma.invoice.count(),
    prisma.trainingPoint.count(),
    prisma.studentRequest.count(),
    prisma.questionBank.count(),
    prisma.quiz.count(),
    prisma.team.count(),
  ]);

  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  console.log("\n📊 === FINAL NEON DATABASE SUMMARY ===");
  console.table({
    faculties,
    departments,
    majors,
    courses,
    curriculums,
    curriculumCourses,
    teachers,
    students,
    classes,
    approvedClasses,
    practiceGroups,
    regPeriods,
    schedules,
    attendances,
    exams,
    grades,
    tuitionConfigs,
    invoices,
    trainingPoints,
    studentRequests,
    questionBanks,
    quizzes,
    teams,
  });
  console.log(`✅ Relational Seeding completed in ${elapsed}s!`);
}

main()
  .catch((err) => {
    console.error("❌ Seeding failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
