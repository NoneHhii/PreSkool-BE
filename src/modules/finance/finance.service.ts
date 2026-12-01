import prisma from "../../config/prisma.ts";
import { AppError } from "../../utils/errors.ts";

const resolveTuitionConfig = async (
    academicYear: string,
    semester: number,
    cohort: string | null,
    majorId: string | null
) => {
    // Priority 1: Exact match (academicYear, semester, cohort, majorId)
    if (cohort && majorId) {
        const exact = await prisma.tuitionFeeConfig.findFirst({
            where: { academicYear, semester, cohort, majorId },
        });
        if (exact) return exact;
    }

    // Priority 2: Match cohort only (majorId = null)
    if (cohort) {
        const byCohort = await prisma.tuitionFeeConfig.findFirst({
            where: { academicYear, semester, cohort, majorId: null },
        });
        if (byCohort) return byCohort;
    }

    // Priority 3: Match majorId only (cohort = null)
    if (majorId) {
        const byMajor = await prisma.tuitionFeeConfig.findFirst({
            where: { academicYear, semester, cohort: null, majorId },
        });
        if (byMajor) return byMajor;
    }

    // Priority 4: University-wide fallback (cohort = null, majorId = null)
    const generic = await prisma.tuitionFeeConfig.findFirst({
        where: { academicYear, semester, cohort: null, majorId: null },
    });
    if (generic) return generic;

    return null;
};

const formatInvoice = (inv: any) => {
    const now = new Date();
    const remainingAmount = Math.max(0, inv.totalAmount - inv.paidAmount);
    const displayStatus =
        inv.status !== "PAID" && new Date(inv.dueDate) < now ? "OVERDUE" : inv.status;

    const tuitionItems = (inv.items || [])
        .filter((it: any) => it.type === "TUITION")
        .map((it: any) => ({
            id: it.id,
            classCode: it.classCode,
            courseName: it.courseName || it.description,
            credits: it.credits ?? 0,
            unitPrice: it.unitPrice ?? inv.pricePerCredit,
            subtotal: it.amount,
        }));

    const extraFees = (inv.items || [])
        .filter((it: any) => it.type !== "TUITION")
        .map((it: any) => ({
            id: it.id,
            name: it.description,
            type: it.type,
            amount: it.amount,
        }));

    return {
        id: inv.id,
        studentId: inv.studentId,
        student: inv.student
            ? {
                  id: inv.student.id,
                  studentCode: inv.student.studentCode,
                  cohort: inv.student.cohort,
                  fullName: inv.student.user?.profile?.fullName,
                  major: inv.student.major,
              }
            : undefined,
        academicYear: inv.academicYear,
        semester: inv.semester,
        totalCredits: inv.totalCredits,
        pricePerCredit: inv.pricePerCredit,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        remainingAmount,
        status: displayStatus,
        rawStatus: inv.status,
        dueDate: inv.dueDate,
        items: tuitionItems,
        extraFees,
        payments: inv.payments || [],
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
    };
};

export const createTuitionConfig = async (data: {
    academicYear: string;
    semester: number;
    majorId?: string | null;
    cohort?: string | null;
    pricePerCredit: number;
}) => {
    const majorId = data.majorId ?? null;
    const cohort = data.cohort ?? null;

    const existing = await prisma.tuitionFeeConfig.findFirst({
        where: {
            academicYear: data.academicYear,
            semester: data.semester,
            majorId,
            cohort,
        },
    });
    if (existing) {
        throw new AppError(
            409,
            "CONFIG_ALREADY_EXISTS",
            "Đã tồn tại cấu hình đơn giá tín chỉ cho học kỳ, khóa và ngành này."
        );
    }

    return prisma.tuitionFeeConfig.create({
        data: {
            academicYear: data.academicYear,
            semester: data.semester,
            majorId,
            cohort,
            pricePerCredit: data.pricePerCredit,
        },
        include: { major: { select: { id: true, code: true, name: true } } },
    });
};

export const getTuitionConfigs = async (query?: {
    academicYear?: string;
    semester?: number;
    cohort?: string;
    majorId?: string;
}) => {
    const where: any = {};
    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;
    if (query?.cohort) where.cohort = query.cohort;
    if (query?.majorId) where.majorId = query.majorId;

    return prisma.tuitionFeeConfig.findMany({
        where,
        include: { major: { select: { id: true, code: true, name: true } } },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }, { createdAt: "desc" }],
    });
};

export const updateTuitionConfig = async (id: string, data: any) => {
    const existing = await prisma.tuitionFeeConfig.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "CONFIG_NOT_FOUND", "Không tìm thấy cấu hình học phí.");

    const usedInvoiceCount = await prisma.invoice.count({
        where: { academicYear: existing.academicYear, semester: existing.semester },
    });
    if (usedInvoiceCount > 0) {
        throw new AppError(
            400,
            "CONFIG_IN_USE",
            "Không thể sửa cấu hình khi học kỳ này đã phát sinh hóa đơn."
        );
    }

    return prisma.tuitionFeeConfig.update({
        where: { id },
        data,
        include: { major: { select: { id: true, code: true, name: true } } },
    });
};

export const deleteTuitionConfig = async (id: string) => {
    const existing = await prisma.tuitionFeeConfig.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "CONFIG_NOT_FOUND", "Không tìm thấy cấu hình học phí.");

    const usedInvoiceCount = await prisma.invoice.count({
        where: { academicYear: existing.academicYear, semester: existing.semester },
    });
    if (usedInvoiceCount > 0) {
        throw new AppError(
            400,
            "CONFIG_IN_USE",
            "Không thể xóa cấu hình khi học kỳ này đã phát sinh hóa đơn."
        );
    }

    return prisma.tuitionFeeConfig.delete({ where: { id } });
};

export const generateInvoice = async (data: {
    studentId: string;
    academicYear: string;
    semester: number;
    dueDate: string;
    extraFees?: { name: string; amount: number; type?: any }[];
}) => {
    const { studentId, academicYear, semester, dueDate, extraFees = [] } = data;

    const student = await prisma.student.findUnique({ where: { id: studentId } });
    if (!student) throw new AppError(404, "STUDENT_NOT_FOUND", "Không tìm thấy sinh viên.");

    const config = await resolveTuitionConfig(
        academicYear,
        semester,
        student.cohort,
        student.majorId
    );
    if (!config) {
        throw new AppError(
            400,
            "TUITION_CONFIG_NOT_FOUND",
            "Chưa thiết lập đơn giá tín chỉ cho học kỳ/khóa/ngành này."
        );
    }

    const enrolledClasses = await prisma.classStudent.findMany({
        where: {
            studentId,
            registrationStatus: "ENROLLED",
            class: { academicYear, semester },
        },
        include: { class: { include: { course: true } } },
    });

    const totalCredits = enrolledClasses.reduce((sum, cs) => sum + cs.class.course.credits, 0);
    if (totalCredits === 0) {
        throw new AppError(
            400,
            "NO_ENROLLED_COURSES",
            "Sinh viên chưa đăng ký học phần nào trong học kỳ này."
        );
    }

    const tuitionItemsData = enrolledClasses.map((cs) => {
        const credits = cs.class.course.credits;
        const amount = credits * config.pricePerCredit;
        return {
            description: `${cs.class.course.name} (${cs.class.code})`,
            amount,
            type: "TUITION" as const,
            classCode: cs.class.code,
            courseName: cs.class.course.name,
            credits,
            unitPrice: config.pricePerCredit,
        };
    });

    const extraItemsData = extraFees.map((fee) => ({
        description: fee.name,
        amount: fee.amount,
        type: (fee.type ?? "OTHER") as any,
        classCode: null,
        courseName: null,
        credits: null,
        unitPrice: null,
    }));

    const tuitionAmount = totalCredits * config.pricePerCredit;
    const extraFeesTotal = extraFees.reduce((sum, f) => sum + f.amount, 0);
    const totalAmount = tuitionAmount + extraFeesTotal;

    const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.invoice.findFirst({
            where: { studentId, academicYear, semester },
        });

        if (existing) {
            if (existing.paidAmount > 0 || existing.status === "PAID") {
                throw new AppError(
                    409,
                    "INVOICE_ALREADY_PAID",
                    "Hóa đơn học kỳ này đã phát sinh thanh toán, không thể tái phát hành."
                );
            }

            await tx.invoiceItem.deleteMany({ where: { invoiceId: existing.id } });
            await tx.invoice.update({
                where: { id: existing.id },
                data: {
                    totalCredits,
                    pricePerCredit: config.pricePerCredit,
                    totalAmount,
                    dueDate: new Date(dueDate),
                },
            });
            await tx.invoiceItem.createMany({
                data: [...tuitionItemsData, ...extraItemsData].map((item) => ({
                    ...item,
                    invoiceId: existing.id,
                })),
            });

            const full = await tx.invoice.findUnique({
                where: { id: existing.id },
                include: { items: true, payments: true },
            });
            return { action: "UPDATED" as const, invoice: formatInvoice(full) };
        }

        const invoice = await tx.invoice.create({
            data: {
                studentId,
                academicYear,
                semester,
                totalCredits,
                pricePerCredit: config.pricePerCredit,
                dueDate: new Date(dueDate),
                totalAmount,
                status: "UNPAID",
            },
        });

        await tx.invoiceItem.createMany({
            data: [...tuitionItemsData, ...extraItemsData].map((item) => ({
                ...item,
                invoiceId: invoice.id,
            })),
        });

        const full = await tx.invoice.findUnique({
            where: { id: invoice.id },
            include: { items: true, payments: true },
        });
        return { action: "CREATED" as const, invoice: formatInvoice(full) };
    });

    return result;
};

export const generateBatchInvoices = async (data: {
    academicYear: string;
    semester: number;
    dueDate: string;
    cohort?: string;
    majorId?: string;
    extraFees?: { name: string; amount: number; type?: any }[];
}) => {
    const studentWhere: any = {
        status: "ACTIVE",
        classes: {
            some: {
                registrationStatus: "ENROLLED",
                class: {
                    academicYear: data.academicYear,
                    semester: data.semester,
                },
            },
        },
    };
    if (data.cohort) studentWhere.cohort = data.cohort;
    if (data.majorId) studentWhere.majorId = data.majorId;

    const students = await prisma.student.findMany({ where: studentWhere });

    let generatedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: { studentCode: string; reason: string }[] = [];

    for (const student of students) {
        try {
            const res = await generateInvoice({
                studentId: student.id,
                academicYear: data.academicYear,
                semester: data.semester,
                dueDate: data.dueDate,
                extraFees: data.extraFees,
            });
            if (res.action === "CREATED") generatedCount++;
            else updatedCount++;
        } catch (err: any) {
            skippedCount++;
            errors.push({
                studentCode: student.studentCode,
                reason: err.message,
            });
        }
    }

    return {
        generatedCount,
        updatedCount,
        skippedCount,
        errors,
    };
};

export const getInvoices = async (
    user: { role: string; studentId?: string },
    query?: {
        studentId?: string;
        academicYear?: string;
        semester?: number;
        status?: string;
        cohort?: string;
        majorId?: string;
    }
) => {
    const where: any = {};

    if (user.role === "STUDENT") {
        if (!user.studentId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ sinh viên.");
        where.studentId = user.studentId;
    } else if (query?.studentId) {
        where.studentId = query.studentId;
    }

    if (query?.academicYear) where.academicYear = query.academicYear;
    if (query?.semester !== undefined && !isNaN(query.semester)) where.semester = query.semester;
    if (query?.cohort || query?.majorId) {
        where.student = {
            ...(query.cohort ? { cohort: query.cohort } : {}),
            ...(query.majorId ? { majorId: query.majorId } : {}),
        };
    }

    if (query?.status && query.status !== "OVERDUE") {
        where.status = query.status;
    } else if (query?.status === "OVERDUE") {
        where.status = { in: ["UNPAID", "PARTIAL"] };
        where.dueDate = { lt: new Date() };
    }

    const invoices = await prisma.invoice.findMany({
        where,
        include: {
            student: {
                include: {
                    user: { include: { profile: true } },
                    major: { select: { id: true, code: true, name: true } },
                },
            },
            items: true,
            payments: { orderBy: { paidAt: "desc" } },
        },
        orderBy: [{ academicYear: "desc" }, { semester: "desc" }, { createdAt: "desc" }],
    });

    return invoices.map(formatInvoice);
};

export const getInvoicesByStudent = async (studentId: string) => {
    return getInvoices({ role: "STUDENT", studentId });
};

export const processPayment = async (
    data: { invoiceId: string; amount: number; paymentMethod: any; transactionRef?: string },
    user: { role: string; userId: string; studentId?: string }
) => {
    return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${data.invoiceId} FOR UPDATE`;

        const invoice = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
        if (!invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn.");

        if (user.role === "STUDENT" && invoice.studentId !== user.studentId) {
            throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thanh toán hóa đơn của sinh viên khác.");
        }

        if (invoice.status === "PAID") {
            throw new AppError(400, "INVOICE_ALREADY_PAID", "Hóa đơn này đã được thanh toán đủ.");
        }

        const remainingAmount = invoice.totalAmount - invoice.paidAmount;
        if (data.amount > remainingAmount) {
            throw new AppError(
                400,
                "PAYMENT_EXCEEDS_REMAINING",
                `Số tiền thanh toán (${data.amount}) vượt quá số nợ còn lại (${remainingAmount}).`
            );
        }

        if (data.transactionRef) {
            const dupRef = await tx.paymentTransaction.findFirst({
                where: { transactionRef: data.transactionRef },
            });
            if (dupRef) {
                throw new AppError(
                    409,
                    "DUPLICATE_TRANSACTION_REF",
                    `Mã giao dịch "${data.transactionRef}" đã được ghi nhận trước đó.`
                );
            }
        }

        const collectedById = user.role === "ADMIN" ? user.userId : undefined;
        const payment = await tx.paymentTransaction.create({
            data: {
                invoiceId: invoice.id,
                amount: data.amount,
                paymentMethod: data.paymentMethod,
                transactionRef: data.transactionRef,
                collectedById,
            },
        });

        const newPaidAmount = invoice.paidAmount + data.amount;
        const newStatus: "UNPAID" | "PARTIAL" | "PAID" =
            newPaidAmount >= invoice.totalAmount ? "PAID" : "PARTIAL";

        const updatedInvoice = await tx.invoice.update({
            where: { id: invoice.id },
            data: {
                paidAmount: newPaidAmount,
                status: newStatus,
            },
            include: { items: true, payments: true },
        });

        return {
            payment,
            invoice: formatInvoice(updatedInvoice),
        };
    });
};
