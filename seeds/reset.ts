import "dotenv/config";
import { pathToFileURL } from "url";
import prisma from "../src/config/prisma.ts";

export async function runReset() {
  console.log("=== [RESET] Clearing Operational / Transactional Data (Preserving Base Accounts) ===");

  await prisma.$transaction([
    prisma.quizAttemptAnswer.deleteMany(),
    prisma.quizAttempt.deleteMany(),
    prisma.quizQuestion.deleteMany(),
    prisma.quiz.deleteMany(),
    prisma.courseAnnouncement.deleteMany(),
    prisma.rescoreRequest.deleteMany(),
    prisma.gradeAuditLog.deleteMany(),
    prisma.grade.deleteMany(),
    prisma.examStudent.deleteMany(),
    prisma.examRoom.deleteMany(),
    prisma.exam.deleteMany(),
    prisma.attendance.deleteMany(),
    prisma.paymentTransaction.deleteMany(),
    prisma.invoiceItem.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.trainingPoint.deleteMany(),
    prisma.studentRequest.deleteMany(),
    prisma.teamMessage.deleteMany(),
    prisma.teamTask.deleteMany(),
    prisma.teamFile.deleteMany(),
    prisma.registrationPeriod.deleteMany(),
  ]);

  console.log("[RESET DONE] Operational tables cleared cleanly. Users, Students, Teachers, Classes, and Curriculums preserved.");
}

const isDirectRun =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  runReset()
    .catch((err) => {
      console.error("Error resetting operational data:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
