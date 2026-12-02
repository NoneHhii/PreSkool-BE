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
        discountAmount: inv.discountAmount ?? 0,
        discountReason: inv.discountReason ?? null,
        creditBalance: inv.creditBalance ?? 0,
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

    const student = await prisma.student.findUnique({
        where: { id: studentId },
        include: { user: { include: { profile: true } } },
    });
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

    let discountAmount = 0;
    let discountReason: string | null = null;
    const policyCode = student.user?.profile?.policyObject;
    if (policyCode) {
        const exemption = await prisma.tuitionPolicyExemption.findFirst({
            where: { policyCode, isActive: true },
        });
        if (exemption && exemption.discountPercent > 0) {
            discountAmount = Math.round(tuitionAmount * (exemption.discountPercent / 100));
            discountReason = `${exemption.name} (-${exemption.discountPercent}%)`;
        }
    }

    const totalAmount = Math.max(0, tuitionAmount - discountAmount) + extraFeesTotal;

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
                    discountAmount,
                    discountReason,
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
                discountAmount,
                discountReason,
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

export const generateUniqueReceiptNumber = async (tx: any): Promise<string> => {
    for (let i = 0; i < 5; i++) {
        const candidate = `RCP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const existing = await tx.paymentTransaction.findFirst({
            where: { receiptNumber: candidate },
            select: { id: true },
        });
        if (!existing) return candidate;
    }
    return `RCP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
};

export const processPayment = async (
    data: { invoiceId: string; amount: number; paymentMethod: any; transactionRef?: string },
    user: { role: string; userId: string; studentId?: string }
) => {
    if (user.role !== "ADMIN") {
        throw new AppError(
            403,
            "STUDENT_PAYMENT_FORBIDDEN",
            "Sinh viên không có quyền trực tiếp gạch nợ hóa đơn. Vui lòng dùng cổng thanh toán chờ đối soát."
        );
    }

    return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${data.invoiceId} FOR UPDATE`;

        const invoice = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
        if (!invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn.");

        if (invoice.status === "PAID") {
            throw new AppError(400, "INVOICE_ALREADY_PAID", "Hóa đơn này đã được thanh toán đủ.");
        }

        const remainingAmount = Math.max(0, invoice.totalAmount - invoice.paidAmount);
        if (data.amount <= 0 || data.amount > remainingAmount) {
            throw new AppError(
                400,
                "PAYMENT_AMOUNT_EXCEEDS_REMAINING",
                `Số tiền thanh toán (${data.amount}) không hợp lệ hoặc vượt quá công nợ còn lại (${remainingAmount}).`,
                { remainingAmount, requestedAmount: data.amount }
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

        const receiptNumber = await generateUniqueReceiptNumber(tx);
        const payment = await tx.paymentTransaction.create({
            data: {
                invoiceId: invoice.id,
                amount: data.amount,
                paymentMethod: data.paymentMethod,
                status: "CONFIRMED",
                transactionRef: data.transactionRef,
                receiptNumber,
                collectedById: user.userId,
                confirmedById: user.userId,
                confirmedAt: new Date(),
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

export const createStudentPaymentIntent = async (
    data: {
        invoiceId: string;
        amount: number;
        paymentMethod: "BANK_TRANSFER" | "VNPAY" | "MOMO" | "CASH";
        transactionRef?: string;
        proofUrl?: string;
    },
    user: { role: string; userId: string; studentId?: string }
) => {
    if (user.role !== "STUDENT" || !user.studentId) {
        throw new AppError(403, "FORBIDDEN", "Chỉ sinh viên mới được phép gửi yêu cầu thanh toán.");
    }

    if (data.paymentMethod === "CASH") {
        throw new AppError(
            403,
            "STUDENT_PAYMENT_FORBIDDEN",
            "Sinh viên không được phép tự tạo giao dịch thanh toán tiền mặt (CASH)."
        );
    }

    return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${data.invoiceId} FOR UPDATE`;

        const invoice = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
        if (!invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn.");

        if (invoice.studentId !== user.studentId) {
            throw new AppError(403, "FORBIDDEN", "Bạn không có quyền gửi thanh toán cho hóa đơn của sinh viên khác.");
        }

        if (invoice.status === "PAID") {
            throw new AppError(400, "INVOICE_ALREADY_PAID", "Hóa đơn này đã được thanh toán đủ.");
        }

        const remainingAmount = Math.max(0, invoice.totalAmount - invoice.paidAmount);
        if (data.amount <= 0 || data.amount > remainingAmount) {
            throw new AppError(
                400,
                "PAYMENT_AMOUNT_EXCEEDS_REMAINING",
                `Số tiền thanh toán (${data.amount}) không hợp lệ hoặc vượt quá công nợ còn lại (${remainingAmount}).`,
                { remainingAmount, requestedAmount: data.amount }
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

        const payment = await tx.paymentTransaction.create({
            data: {
                invoiceId: invoice.id,
                amount: data.amount,
                paymentMethod: data.paymentMethod,
                status: "PENDING",
                transactionRef: data.transactionRef,
                proofUrl: data.proofUrl,
                submittedById: user.userId,
            },
        });

        return {
            paymentId: payment.id,
            invoiceId: invoice.id,
            amount: payment.amount,
            paymentMethod: payment.paymentMethod,
            status: payment.status,
            qrContent: `PRESKOOL ${invoice.id.slice(0, 8).toUpperCase()} ${payment.amount}`,
        };
    });
};

// =============================================================================
// FINANCE ERP P2: POLICY EXEMPTIONS, SYNC CREDITS, RECONCILIATION & RECEIPT
// =============================================================================
export const listPolicyExemptions = async (onlyActive = false) => {
    return prisma.tuitionPolicyExemption.findMany({
        where: onlyActive ? { isActive: true } : {},
        orderBy: { policyCode: "asc" },
    });
};

export const createPolicyExemption = async (data: {
    policyCode: string;
    name: string;
    discountPercent: number;
    description?: string;
    isActive?: boolean;
}) => {
    const existing = await prisma.tuitionPolicyExemption.findUnique({ where: { policyCode: data.policyCode } });
    if (existing) {
        throw new AppError(409, "POLICY_CODE_EXISTS", `Mã miễn giảm ${data.policyCode} đã tồn tại.`);
    }
    return prisma.tuitionPolicyExemption.create({
        data: {
            policyCode: data.policyCode,
            name: data.name,
            discountPercent: data.discountPercent,
            description: data.description ?? null,
            isActive: data.isActive ?? true,
        },
    });
};

export const updatePolicyExemption = async (id: string, data: any) => {
    const existing = await prisma.tuitionPolicyExemption.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách miễn giảm.");

    return prisma.tuitionPolicyExemption.update({
        where: { id },
        data: {
            ...(data.policyCode !== undefined ? { policyCode: data.policyCode } : {}),
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.discountPercent !== undefined ? { discountPercent: data.discountPercent } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
    });
};

export const deletePolicyExemption = async (id: string) => {
    const existing = await prisma.tuitionPolicyExemption.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách miễn giảm.");
    await prisma.tuitionPolicyExemption.delete({ where: { id } });
    return { deletedId: id };
};

export const syncInvoiceCredits = async (invoiceId: string) => {
    const invoice = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: {
            student: { include: { user: { include: { profile: true } } } },
            items: true,
        },
    });
    if (!invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn.");

    const config = await resolveTuitionConfig(
        invoice.academicYear,
        invoice.semester,
        invoice.student.cohort,
        invoice.student.majorId
    );
    const pricePerCredit = config?.pricePerCredit ?? invoice.pricePerCredit;

    const enrolledClasses = await prisma.classStudent.findMany({
        where: {
            studentId: invoice.studentId,
            registrationStatus: "ENROLLED",
            class: { academicYear: invoice.academicYear, semester: invoice.semester },
        },
        include: { class: { include: { course: true } } },
    });

    const totalCredits = enrolledClasses.reduce((sum, cs) => sum + cs.class.course.credits, 0);
    const tuitionAmount = totalCredits * pricePerCredit;
    const extraFeesTotal = invoice.items
        .filter((i) => i.type !== "TUITION")
        .reduce((sum, i) => sum + i.amount, 0);

    let discountAmount = 0;
    let discountReason: string | null = null;
    const policyCode = invoice.student.user?.profile?.policyObject;
    if (policyCode) {
        const exemption = await prisma.tuitionPolicyExemption.findFirst({
            where: { policyCode, isActive: true },
        });
        if (exemption && exemption.discountPercent > 0) {
            discountAmount = Math.round(tuitionAmount * (exemption.discountPercent / 100));
            discountReason = `${exemption.name} (-${exemption.discountPercent}%)`;
        }
    }

    const totalAmount = Math.max(0, tuitionAmount - discountAmount) + extraFeesTotal;
    const creditBalance = Math.max(0, invoice.paidAmount - totalAmount);
    const newStatus: "UNPAID" | "PARTIAL" | "PAID" =
        invoice.paidAmount >= totalAmount ? "PAID" : invoice.paidAmount > 0 ? "PARTIAL" : "UNPAID";

    return prisma.$transaction(async (tx) => {
        await tx.invoiceItem.deleteMany({
            where: { invoiceId: invoice.id, type: "TUITION" },
        });

        if (enrolledClasses.length > 0) {
            await tx.invoiceItem.createMany({
                data: enrolledClasses.map((cs) => ({
                    invoiceId: invoice.id,
                    description: `${cs.class.course.name} (${cs.class.code})`,
                    amount: cs.class.course.credits * pricePerCredit,
                    type: "TUITION" as const,
                    classCode: cs.class.code,
                    courseName: cs.class.course.name,
                    credits: cs.class.course.credits,
                    unitPrice: pricePerCredit,
                })),
            });
        }

        const updated = await tx.invoice.update({
            where: { id: invoice.id },
            data: {
                totalCredits,
                pricePerCredit,
                discountAmount,
                discountReason,
                totalAmount,
                creditBalance,
                status: newStatus,
            },
            include: { items: true, payments: true },
        });

        return formatInvoice(updated);
    });
};

export const listPayments = async (
    query: { status?: string; studentId?: string; invoiceId?: string },
    user: { role: string; studentId?: string }
) => {
    const where: any = {};
    if (query.status) where.status = query.status;
    if (query.invoiceId) where.invoiceId = query.invoiceId;

    if (user.role === "STUDENT") {
        if (!user.studentId) throw new AppError(403, "FORBIDDEN", "Không tìm thấy hồ sơ sinh viên.");
        where.invoice = { studentId: user.studentId };
    } else if (query.studentId) {
        where.invoice = { studentId: query.studentId };
    }

    return prisma.paymentTransaction.findMany({
        where,
        include: {
            invoice: {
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
        orderBy: { paidAt: "desc" },
    });
};

export const confirmPayment = async (paymentId: string, adminUserId: string) => {
    return prisma.$transaction(async (tx) => {
        const payment = await tx.paymentTransaction.findUnique({
            where: { id: paymentId },
            include: {
                invoice: {
                    include: { student: { select: { id: true, userId: true } } },
                },
            },
        });
        if (!payment) throw new AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán.");
        if (payment.status !== "PENDING") {
            throw new AppError(
                409,
                "PAYMENT_ALREADY_PROCESSED",
                `Giao dịch này đã ở trạng thái ${payment.status}, không thể xác nhận lại.`
            );
        }

        await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${payment.invoiceId} FOR UPDATE`;
        const invoice = await tx.invoice.findUnique({ where: { id: payment.invoiceId } });
        if (!invoice) throw new AppError(404, "INVOICE_NOT_FOUND", "Không tìm thấy hóa đơn.");

        const remainingAmount = Math.max(0, invoice.totalAmount - invoice.paidAmount);
        if (payment.amount > remainingAmount) {
            throw new AppError(
                400,
                "PAYMENT_AMOUNT_EXCEEDS_REMAINING",
                `Số tiền giao dịch (${payment.amount}) vượt quá công nợ còn lại (${remainingAmount}).`,
                { remainingAmount, requestedAmount: payment.amount }
            );
        }

        const receiptNumber = await generateUniqueReceiptNumber(tx);
        const confirmedPayment = await tx.paymentTransaction.update({
            where: { id: payment.id },
            data: {
                status: "CONFIRMED",
                receiptNumber,
                confirmedById: adminUserId,
                confirmedAt: new Date(),
                collectedById: adminUserId,
            },
        });

        const newPaidAmount = invoice.paidAmount + payment.amount;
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

        if (payment.invoice.student?.userId) {
            await tx.unifiedNotification.create({
                data: {
                    userId: payment.invoice.student.userId,
                    source: "FINANCE",
                    title: "Xác nhận thanh toán học phí",
                    content: `Biên lai ${receiptNumber}: Đã ghi nhận thanh toán ${payment.amount.toLocaleString("vi-VN")} VNĐ.`,
                    linkTab: "finance",
                    refId: payment.id,
                },
            });
        }

        return {
            payment: confirmedPayment,
            invoice: formatInvoice(updatedInvoice),
        };
    });
};

export const rejectPayment = async (paymentId: string, reason: string | undefined, adminUserId: string) => {
    return prisma.$transaction(async (tx) => {
        const payment = await tx.paymentTransaction.findUnique({
            where: { id: paymentId },
            include: { invoice: { include: { student: { select: { userId: true } } } } },
        });
        if (!payment) throw new AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán.");
        if (payment.status !== "PENDING") {
            throw new AppError(
                409,
                "PAYMENT_ALREADY_PROCESSED",
                `Giao dịch này đã ở trạng thái ${payment.status}, không thể từ chối.`
            );
        }

        const rejected = await tx.paymentTransaction.update({
            where: { id: payment.id },
            data: {
                status: "REJECTED",
                rejectReason: reason ?? "Không khớp đối soát giao dịch ngân hàng",
                confirmedById: adminUserId,
                confirmedAt: new Date(),
            },
        });

        if (payment.invoice.student?.userId) {
            await tx.unifiedNotification.create({
                data: {
                    userId: payment.invoice.student.userId,
                    source: "FINANCE",
                    title: "Giao dịch thanh toán bị từ chối",
                    content: `Lệnh thanh toán ${payment.amount.toLocaleString("vi-VN")} VNĐ không được xác nhận: ${rejected.rejectReason}`,
                    linkTab: "finance",
                    refId: payment.id,
                },
            });
        }

        return rejected;
    });
};

export const getPaymentReceipt = async (paymentId: string, user: { role: string; studentId?: string }) => {
    const payment = await prisma.paymentTransaction.findUnique({
        where: { id: paymentId },
        include: {
            invoice: {
                include: {
                    items: true,
                    student: {
                        include: {
                            user: { include: { profile: true } },
                            major: true,
                            homeroomClass: true,
                        },
                    },
                },
            },
        },
    });
    if (!payment) throw new AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán.");

    if (user.role === "STUDENT" && payment.invoice.studentId !== user.studentId) {
        throw new AppError(403, "FORBIDDEN", "Bạn không có quyền xem biên lai của sinh viên khác.");
    }

    if (payment.status !== "CONFIRMED") {
        throw new AppError(400, "PAYMENT_NOT_CONFIRMED", "Giao dịch chưa được xác nhận nên chưa có biên lai hợp lệ.");
    }

    return {
        receiptNumber: payment.receiptNumber,
        paymentId: payment.id,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        transactionRef: payment.transactionRef,
        confirmedAt: payment.confirmedAt || payment.paidAt,
        student: {
            id: payment.invoice.student.id,
            studentCode: payment.invoice.student.studentCode,
            fullName: payment.invoice.student.user.profile?.fullName || payment.invoice.student.user.email,
            major: payment.invoice.student.major?.name || null,
            homeroomClass: payment.invoice.student.homeroomClass?.name || null,
        },
        invoice: {
            id: payment.invoice.id,
            academicYear: payment.invoice.academicYear,
            semester: payment.invoice.semester,
            totalCredits: payment.invoice.totalCredits,
            discountAmount: payment.invoice.discountAmount,
            discountReason: payment.invoice.discountReason,
            totalAmount: payment.invoice.totalAmount,
            paidAmount: payment.invoice.paidAmount,
            remainingAmount: Math.max(0, payment.invoice.totalAmount - payment.invoice.paidAmount),
            status: payment.invoice.status,
            items: payment.invoice.items,
        },
    };
};
