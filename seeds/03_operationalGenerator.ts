import "dotenv/config";
import { pathToFileURL } from "url";
import { AttendanceStatus, InvoiceItemType, InvoiceStatus, PaymentMethod } from "@prisma/client";
import prisma from "../src/config/prisma.ts";
import { syncTeamFromClass } from "../src/modules/teams/teams.service.ts";

function computeGradeMetrics(processScore: number, midtermScore: number, finalScore: number) {
  const totalScore = Number((0.2 * processScore + 0.3 * midtermScore + 0.5 * finalScore).toFixed(2));
  let letterGrade = "F";
  let gpa4 = 0.0;
  if (totalScore >= 8.5) {
    letterGrade = "A";
    gpa4 = 4.0;
  } else if (totalScore >= 8.0) {
    letterGrade = "B+";
    gpa4 = 3.5;
  } else if (totalScore >= 7.0) {
    letterGrade = "B";
    gpa4 = 3.0;
  } else if (totalScore >= 6.5) {
    letterGrade = "C+";
    gpa4 = 2.5;
  } else if (totalScore >= 5.5) {
    letterGrade = "C";
    gpa4 = 2.0;
  } else if (totalScore >= 5.0) {
    letterGrade = "D+";
    gpa4 = 1.5;
  } else if (totalScore >= 4.0) {
    letterGrade = "D";
    gpa4 = 1.0;
  }
  return {
    totalScore,
    letterGrade,
    gpa4,
    isPassed: totalScore >= 4.0,
  };
}

function classifyTrainingPoint(score: number): string {
  if (score >= 90) return "Xuất sắc";
  if (score >= 80) return "Tốt";
  if (score >= 65) return "Khá";
  if (score >= 50) return "Trung bình";
  return "Yếu";
}

function resolvePricePerCredit(
  configs: Array<{ academicYear: string; semester: number; majorId: string | null; cohort: string | null; pricePerCredit: number }>,
  academicYear: string,
  semester: number,
  majorId: string | null,
  cohort: string | null
): number {
  const termConfigs = configs.filter(
    (c) => c.academicYear === academicYear && c.semester === semester
  );
  const exact = termConfigs.find((c) => c.majorId === majorId && c.cohort === cohort);
  if (exact) return exact.pricePerCredit;
  const byMajor = termConfigs.find((c) => c.majorId === majorId && !c.cohort);
  if (byMajor) return byMajor.pricePerCredit;
  const byCohort = termConfigs.find((c) => !c.majorId && c.cohort === cohort);
  if (byCohort) return byCohort.pricePerCredit;
  const globalCfg = termConfigs.find((c) => !c.majorId && !c.cohort);
  return globalCfg?.pricePerCredit ?? 650000;
}

export async function runOperationalGenerator() {
  console.log("=== [LAYER 5] Running Operational Data Generator ===");
  const now = new Date();

  const priorityStudent = await prisma.student.findUnique({
    where: { studentCode: "26122008" },
    include: { user: true, classes: { where: { registrationStatus: "ENROLLED" } } },
  });
  const priorityStudentId = priorityStudent?.id;
  const priorityClassIds = new Set(priorityStudent?.classes.map((e) => e.classId) ?? []);

  // Load approved classes with schedules, enrolled students, course, teacher
  const approvedClasses = await prisma.class.findMany({
    where: {
      assignmentStatus: "APPROVED",
      academicYear: "2026-2027",
      semester: 1,
    },
    include: {
      course: true,
      teacher: { include: { user: true } },
      schedules: {
        where: { status: "ACTIVE" },
        orderBy: { date: "asc" },
      },
      students: {
        where: { registrationStatus: "ENROLLED" },
        include: { student: true },
      },
    },
    orderBy: { code: "asc" },
  });

  // Prioritize classes of student 26122008 first, then non-empty classes
  const nonEmptyClasses = approvedClasses
    .filter((c) => c.students.length > 0)
    .sort((a, b) => {
      const aP = priorityClassIds.has(a.id) ? 0 : 1;
      const bP = priorityClassIds.has(b.id) ? 0 : 1;
      return aP - bP;
    });

  // ---------------------------------------------------------------------------
  // 1. ATTENDANCE (Batch insert across past schedules of up to 35 approved classes)
  // ---------------------------------------------------------------------------
  const attendanceClasses = nonEmptyClasses.slice(0, 35);
  const attendanceRows: Array<{
    scheduleId: string;
    studentId: string;
    status: AttendanceStatus;
    notes: string | null;
  }> = [];

  for (let cIdx = 0; cIdx < attendanceClasses.length; cIdx++) {
    const cls = attendanceClasses[cIdx];
    const pastSchedules = cls.schedules.filter((s) => s.date <= now);
    for (let sIdx = 0; sIdx < pastSchedules.length; sIdx++) {
      const sched = pastSchedules[sIdx];
      for (let stIdx = 0; stIdx < cls.students.length; stIdx++) {
        const enr = cls.students[stIdx];
        if (sched.practiceGroupId && enr.practiceGroupId !== sched.practiceGroupId) {
          continue;
        }
        const isPriority = enr.studentId === priorityStudentId;

        let status: AttendanceStatus = "PRESENT";
        let notes: string | null = null;

        if (isPriority) {
          // Keep student 26122008 eligible (~90% attendance, 1 LATE for realism)
          if (sIdx === pastSchedules.length - 1 && cIdx === 0) {
            status = "LATE";
            notes = "Đi muộn 10 phút";
          } else if (sIdx === 1 && cIdx === 2) {
            status = "ABSENT";
            notes = "Vắng có phép";
          }
        } else if (stIdx === cls.students.length - 1 && cIdx < 4) {
          // Give 1 non-priority student in first 4 classes >25% ABSENT for exam-ban testing
          status = sIdx % 2 === 0 ? "ABSENT" : "PRESENT";
          if (status === "ABSENT") notes = "Vắng không phép";
        } else {
          const hash = (cIdx * 7 + sIdx * 13 + stIdx * 3) % 20;
          if (hash === 0) {
            status = "ABSENT";
            notes = "Vắng buổi học";
          } else if (hash === 1) {
            status = "LATE";
            notes = "Đến trễ";
          } else if (hash === 2) {
            status = "EXCUSED";
            notes = "Nghỉ có đơn";
          }
        }

        attendanceRows.push({
          scheduleId: sched.id,
          studentId: enr.studentId,
          status,
          notes,
        });
      }
    }
  }

  let attendanceCreated = 0;
  for (let i = 0; i < attendanceRows.length; i += 1000) {
    const chunk = attendanceRows.slice(i, i + 1000);
    const res = await prisma.attendance.createMany({
      data: chunk,
      skipDuplicates: true,
    });
    attendanceCreated += res.count;
  }

  // ---------------------------------------------------------------------------
  // 2. GRADES & RESCORE REQUESTS
  // ---------------------------------------------------------------------------
  const gradeTargetClasses = nonEmptyClasses.slice(0, 25);
  const gradeRows: Array<{
    classId: string;
    studentId: string;
    processScore: number;
    midtermScore: number;
    finalScore: number;
    totalScore: number;
    letterGrade: string;
    gpa4: number;
    isPassed: boolean;
    isLocked: boolean;
    gradeStatus: string;
    publishedAt: Date | null;
  }> = [];

  for (let cIdx = 0; cIdx < gradeTargetClasses.length; cIdx++) {
    const cls = gradeTargetClasses[cIdx];
    const isPriorityCls = priorityClassIds.has(cls.id);

    // Ensure student 26122008 gets 3 PUBLISHED, 1 LOCKED, 1 DRAFT across their 5 classes
    let gradeStatus: "PUBLISHED" | "LOCKED" | "DRAFT";
    if (isPriorityCls) {
      if (cIdx < 3) gradeStatus = "PUBLISHED";
      else if (cIdx === 3) gradeStatus = "LOCKED";
      else gradeStatus = "DRAFT";
    } else if (cIdx < 13) {
      gradeStatus = "PUBLISHED";
    } else if (cIdx < 18) {
      gradeStatus = "LOCKED";
    } else {
      gradeStatus = "DRAFT";
    }

    const isLocked = gradeStatus !== "DRAFT";
    const publishedAt = gradeStatus === "PUBLISHED" ? now : null;

    for (let stIdx = 0; stIdx < cls.students.length; stIdx++) {
      const enr = cls.students[stIdx];
      const isP = enr.studentId === priorityStudentId;
      const base = isP ? 8.2 - cIdx * 0.2 : 5.5 + ((cIdx * 5 + stIdx * 7) % 42) / 10;
      const pScore = Number(Math.min(10, Math.max(4, base + 0.4)).toFixed(1));
      const mScore = Number(Math.min(10, Math.max(3.5, base)).toFixed(1));
      const fScore = Number(Math.min(10, Math.max(3.0, base - 0.2)).toFixed(1));
      const metrics = computeGradeMetrics(pScore, mScore, fScore);

      gradeRows.push({
        classId: cls.id,
        studentId: enr.studentId,
        processScore: pScore,
        midtermScore: mScore,
        finalScore: fScore,
        ...metrics,
        isLocked,
        gradeStatus,
        publishedAt,
      });
    }
  }

  let gradesCreated = 0;
  for (let i = 0; i < gradeRows.length; i += 1000) {
    const chunk = gradeRows.slice(i, i + 1000);
    const res = await prisma.grade.createMany({
      data: chunk,
      skipDuplicates: true,
    });
    gradesCreated += res.count;
  }

  const existingRescoreCount = await prisma.rescoreRequest.count();
  let rescoresCreated = 0;
  if (existingRescoreCount === 0) {
    const samplePublishedGrades = await prisma.grade.findMany({
      where: {
        gradeStatus: "PUBLISHED",
        ...(priorityStudentId ? { studentId: { not: priorityStudentId } } : {}),
      },
      take: 3,
    });
    for (const g of samplePublishedGrades) {
      await prisma.rescoreRequest.create({
        data: {
          gradeId: g.id,
          studentId: g.studentId,
          reason: "Em xin phúc khảo bài thi cuối kỳ do nghi ngờ sai lệch điểm tự luận.",
          status: "PENDING",
        },
      });
      rescoresCreated++;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. EXAMS (Exam + ExamRoom + ExamStudent)
  // ---------------------------------------------------------------------------
  const existingExams = await prisma.exam.findMany({ select: { classId: true } });
  const classIdsWithExam = new Set(existingExams.map((e) => e.classId));
  const examTargetClasses = nonEmptyClasses.slice(0, 10).filter((c) => !classIdsWithExam.has(c.id));

  let examsCreated = 0;
  for (let i = 0; i < examTargetClasses.length; i++) {
    const cls = examTargetClasses[i];
    const examDay = 21 + (i % 7);
    const examDate = new Date(`2026-12-${String(examDay).padStart(2, "0")}T00:00:00.000Z`);
    const shift = i % 2 === 0 ? "Ca 1 (07:30 - 09:00)" : "Ca 3 (13:30 - 15:00)";
    const roomName = `P${201 + i}`;

    // Check attendance absence rates in DB for this class so ExamStudent eligibility matches reality
    const totalSchedules = cls.schedules.filter((s) => s.date <= now).length;
    const absCounts = await prisma.attendance.groupBy({
      by: ["studentId"],
      where: {
        schedule: { classId: cls.id },
        status: "ABSENT",
      },
      _count: { _all: true },
    });
    const absMap = new Map(absCounts.map((a) => [a.studentId, a._count._all]));

    await prisma.exam.create({
      data: {
        classId: cls.id,
        examDate,
        examType: i % 3 === 0 ? "MULTIPLE_CHOICE" : "ESSAY",
        shift,
        room: roomName,
        rooms: {
          create: {
            roomName,
            capacity: Math.max(40, cls.students.length),
            students: {
              create: cls.students.map((enr, idx) => {
                const abs = absMap.get(enr.studentId) || 0;
                const absentRatio = totalSchedules > 0 ? abs / totalSchedules : 0;
                const isEligible = absentRatio <= 0.2;
                return {
                  studentId: enr.studentId,
                  sbd: `SBD${String(i + 1).padStart(2, "0")}${String(idx + 1).padStart(3, "0")}`,
                  isEligible,
                  ineligibilityReason: isEligible
                    ? null
                    : `Vắng quá 20% số buổi học (${abs}/${totalSchedules} buổi)`,
                };
              }),
            },
          },
        },
      },
    });
    examsCreated++;
  }

  // ---------------------------------------------------------------------------
  // 4. TUITION INVOICES & PAYMENT TRANSACTIONS
  // ---------------------------------------------------------------------------
  const tuitionConfigs = await prisma.tuitionFeeConfig.findMany();
  const existingInvoices = await prisma.invoice.findMany({
    where: { academicYear: "2026-2027", semester: 1 },
    select: { studentId: true },
  });
  const invoicedStudentIds = new Set(existingInvoices.map((inv) => inv.studentId));

  const studentsWithEnrollments = await prisma.student.findMany({
    where: {
      classes: {
        some: {
          registrationStatus: "ENROLLED",
          class: { academicYear: "2026-2027", semester: 1 },
        },
      },
    },
    include: {
      classes: {
        where: {
          registrationStatus: "ENROLLED",
          class: { academicYear: "2026-2027", semester: 1 },
        },
        include: {
          class: { include: { course: true } },
        },
      },
    },
    orderBy: { studentCode: "asc" },
  });

  // Always put student 26122008 first
  const sortedInvoiceStudents = [...studentsWithEnrollments]
    .filter((s) => !invoicedStudentIds.has(s.id))
    .sort((a, b) => (a.studentCode === "26122008" ? -1 : b.studentCode === "26122008" ? 1 : 0))
    .slice(0, 45);

  let invoicesCreated = 0;
  for (let i = 0; i < sortedInvoiceStudents.length; i++) {
    const st = sortedInvoiceStudents[i];
    if (st.classes.length === 0) continue;

    const unitPrice = resolvePricePerCredit(
      tuitionConfigs,
      "2026-2027",
      1,
      st.majorId,
      st.cohort
    );

    const items: Array<{
      description: string;
      amount: number;
      type: InvoiceItemType;
      classCode: string | null;
      courseName: string | null;
      credits: number | null;
      unitPrice: number | null;
    }> = st.classes.map((enr) => {
      const amt = enr.class.course.credits * unitPrice;
      return {
        description: `Học phí ${enr.class.course.name} (${enr.class.code})`,
        amount: amt,
        type: "TUITION",
        classCode: enr.class.code,
        courseName: enr.class.course.name,
        credits: enr.class.course.credits,
        unitPrice,
      };
    });

    if (i % 3 === 0) {
      items.push({
        description: "Bảo hiểm y tế sinh viên năm học 2026-2027",
        amount: 680000,
        type: "HEALTH_INSURANCE",
        classCode: null,
        courseName: null,
        credits: null,
        unitPrice: null,
      });
    }

    const totalCredits = st.classes.reduce((sum, e) => sum + e.class.course.credits, 0);
    const totalAmount = items.reduce((sum, it) => sum + it.amount, 0);

    // 26122008 (index 0) -> PARTIAL (50% paid) so both transaction history & payment button work
    let status: InvoiceStatus = "UNPAID";
    let paidAmount = 0;
    let paymentMethod: PaymentMethod = "VNPAY";

    if (st.studentCode === "26122008" || i % 3 === 1) {
      status = "PARTIAL";
      paidAmount = Math.round(totalAmount * 0.5);
      paymentMethod = "VNPAY";
    } else if (i % 3 === 2) {
      status = "PAID";
      paidAmount = totalAmount;
      paymentMethod = i % 2 === 0 ? "BANK_TRANSFER" : "MOMO";
    }

    await prisma.invoice.create({
      data: {
        studentId: st.id,
        academicYear: "2026-2027",
        semester: 1,
        totalCredits,
        pricePerCredit: unitPrice,
        totalAmount,
        paidAmount,
        status,
        dueDate: new Date("2026-12-25T23:59:59.000Z"),
        items: {
          create: items.map((it) => ({
            description: it.description,
            amount: it.amount,
            type: it.type,
            classCode: it.classCode || null,
            courseName: it.courseName || null,
            credits: it.credits ?? null,
            unitPrice: it.unitPrice ?? null,
          })),
        },
        ...(paidAmount > 0
          ? {
              payments: {
                create: {
                  amount: paidAmount,
                  paymentMethod,
                  transactionRef: `TXN2026_${st.studentCode}_01`,
                },
              },
            }
          : {}),
      },
    });
    invoicesCreated++;
  }

  // ---------------------------------------------------------------------------
  // 5. STUDENT AFFAIRS (TrainingPoint & StudentRequest)
  // ---------------------------------------------------------------------------
  const tpStudents = studentsWithEnrollments
    .slice(0, 50)
    .map((s) => ({ id: s.id, studentCode: s.studentCode }));
  if (priorityStudent && !tpStudents.some((s) => s.id === priorityStudent.id)) {
    tpStudents.unshift({ id: priorityStudent.id, studentCode: priorityStudent.studentCode });
  }

  const tpRows = tpStudents.map((st, idx) => {
    const isP = st.studentCode === "26122008";
    const status = isP
      ? "APPROVED"
      : idx % 3 === 0
      ? "APPROVED"
      : idx % 3 === 1
      ? "ADVISOR_GRADING"
      : "SELF_GRADING";

    const selfScore = isP ? 88 : 75 + (idx % 20);
    const advisorScore = status === "SELF_GRADING" ? null : isP ? 86 : selfScore - 2;
    const finalScore = status === "APPROVED" ? advisorScore : null;
    return {
      studentId: st.id,
      academicYear: "2026-2027",
      semester: 1,
      selfScore,
      classScore: advisorScore,
      advisorScore,
      finalScore,
      classification: finalScore !== null ? classifyTrainingPoint(finalScore) : null,
      status,
    };
  });

  const tpRes = await prisma.trainingPoint.createMany({
    data: tpRows,
    skipDuplicates: true,
  });

  const existingReqCount = await prisma.studentRequest.count();
  let reqsCreated = 0;
  if (existingReqCount < 5) {
    const sampleReqStudents = tpStudents.slice(0, 12);
    const reqTypes = [
      "CERTIFICATE",
      "INTERNSHIP_REFERRAL",
      "TRANSCRIPT",
      "ID_CARD_REPLACEMENT",
    ] as const;
    const reqStatuses = ["PENDING", "PROCESSING", "APPROVED", "REJECTED"] as const;

    const reqRows = sampleReqStudents.map((st, idx) => ({
      studentId: st.id,
      requestType: reqTypes[idx % reqTypes.length],
      status: st.studentCode === "26122008" ? ("APPROVED" as const) : reqStatuses[idx % reqStatuses.length],
      note:
        st.studentCode === "26122008"
          ? "Xin giấy xác nhận sinh viên đang theo học để làm thẻ ưu đãi xe buýt."
          : `Yêu cầu dịch vụ hành chính sinh viên #${idx + 1}`,
      resultAttachmentUrl:
        st.studentCode === "26122008" || reqStatuses[idx % reqStatuses.length] === "APPROVED"
          ? "https://preskool.edu.vn/files/xac-nhan-sinh-vien-mau.pdf"
          : null,
    }));

    await prisma.studentRequest.createMany({ data: reqRows });
    reqsCreated = reqRows.length;
  }

  // ---------------------------------------------------------------------------
  // 6. LMS (Quizzes, Announcements) & MS TEAMS
  // ---------------------------------------------------------------------------
  const allQuestionBanks = await prisma.questionBank.findMany();
  const qbByCourseId = new Map<string, typeof allQuestionBanks>();
  for (const q of allQuestionBanks) {
    const arr = qbByCourseId.get(q.courseId) || [];
    arr.push(q);
    qbByCourseId.set(q.courseId, arr);
  }

  let quizzesCreated = 0;
  let announcementsCreated = 0;
  const lmsClasses = nonEmptyClasses.filter((c) => (qbByCourseId.get(c.courseId)?.length || 0) > 0).slice(0, 8);

  for (const cls of lmsClasses) {
    const existingQuizCount = await prisma.quiz.count({ where: { classId: cls.id } });
    const qList = qbByCourseId.get(cls.courseId) || [];
    if (existingQuizCount === 0 && qList.length > 0) {
      await prisma.quiz.create({
        data: {
          classId: cls.id,
          title: `Kiểm tra trắc nghiệm - ${cls.course.name}`,
          description: "Bài kiểm tra đánh giá kiến thức chương 1-3 (Hệ thống LMS).",
          openTime: new Date(now.getTime() - 3 * 86400000),
          closeTime: new Date(now.getTime() + 21 * 86400000),
          durationMinutes: 20,
          maxAttempts: 2,
          questions: {
            create: qList.map((q, qIdx) => ({
              questionBankId: q.id,
              points: Number((10 / qList.length).toFixed(2)),
              order: qIdx + 1,
            })),
          },
        },
      });
      quizzesCreated++;
    }

    const existingAnnCount = await prisma.courseAnnouncement.count({ where: { classId: cls.id } });
    if (existingAnnCount === 0 && cls.teacher?.user?.id) {
      await prisma.courseAnnouncement.create({
        data: {
          classId: cls.id,
          authorId: cls.teacher.user.id,
          title: `Thông báo kế hoạch học tập & thi giữa kỳ - ${cls.code}`,
          content: `Chào các bạn sinh viên lớp ${cls.code}. Giảng viên đã mở bài kiểm tra trắc nghiệm trực tuyến trên LMS. Các bạn chú ý hoàn thành đúng hạn và đi học đầy đủ để đảm bảo điều kiện dự thi.`,
          isPinned: true,
        },
      });
      announcementsCreated++;
    }
  }

  // Sync MS Teams for 5 representative classes (prioritizing 26122008's classes)
  let teamsSynced = 0;
  const teamClasses = nonEmptyClasses.filter((c) => c.teacher?.user?.id).slice(0, 5);
  for (const cls of teamClasses) {
    const team = await syncTeamFromClass(cls.id);
    const generalChannel = await prisma.teamChannel.findFirst({
      where: { teamId: team.id, name: "general" },
    });
    if (generalChannel && cls.teacher?.user?.id) {
      const msgCount = await prisma.teamMessage.count({ where: { channelId: generalChannel.id } });
      if (msgCount === 0) {
        await prisma.teamMessage.create({
          data: {
            channelId: generalChannel.id,
            senderId: cls.teacher.user.id,
            content: `Chào mừng lớp ${cls.code} (${cls.course.name}) đến với không gian trao đổi PreSkool Teams! Mọi tài liệu và thông báo lịch thi sẽ được cập nhật tại đây.`,
            isPinned: true,
          },
        });
      }
      const taskCount = await prisma.teamTask.count({ where: { channelId: generalChannel.id } });
      if (taskCount === 0) {
        await prisma.teamTask.createMany({
          data: [
            {
              channelId: generalChannel.id,
              title: `Hoàn thành bài tập chương 1-3 (${cls.course.code})`,
              description: "Nộp báo cáo PDF hoặc link repository trước buổi học tuần tới.",
              status: "IN_PROGRESS",
              priority: "HIGH",
              creatorId: cls.teacher.user.id,
              dueDate: new Date(now.getTime() + 7 * 86400000),
              order: 1,
            },
            {
              channelId: generalChannel.id,
              title: "Ôn tập đề cương kiểm tra giữa kỳ",
              description: "Làm bài Quiz luyện tập trên phân hệ LMS 2.0.",
              status: "TODO",
              priority: "MEDIUM",
              creatorId: cls.teacher.user.id,
              dueDate: new Date(now.getTime() + 14 * 86400000),
              order: 2,
            },
          ],
        });
      }
    }
    teamsSynced++;
  }

  console.log(
    `[LAYER 5 DONE] Attendances added: ${attendanceCreated}, Grades added: ${gradesCreated}, RescoreRequests added: ${rescoresCreated}, Exams created: ${examsCreated}, Invoices created: ${invoicesCreated}, TrainingPoints added: ${tpRes.count}, StudentRequests added: ${reqsCreated}, Quizzes created: ${quizzesCreated}, Announcements created: ${announcementsCreated}, Teams synced: ${teamsSynced}`
  );
}

const isDirectRun =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  runOperationalGenerator()
    .catch((err) => {
      console.error("Error in operational generator:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
