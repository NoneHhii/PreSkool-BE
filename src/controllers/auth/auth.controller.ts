import type { Response, Request } from "express";
import * as authService from "../../modules/auth/auth.service.ts";
import { hashPassword } from "../../utils/password.ts";
import prisma from "../../config/prisma.ts";
import * as XLSX from "xlsx";
import { verifyAccessToken } from "../../utils/jwt.ts";
import { handleControllerError } from "../../utils/errors.ts";

export const login = async (
    req: Request,
    res: Response
) => {
    try {
        const {
            usernameOrEmail,
            password,
        } = req.body;

        if (!usernameOrEmail || !password) {
            return res.status(400).json({
                statusCode: 400,
                errorCode: "MISSING_CREDENTIALS",
                message: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu",
            });
        }

        const result = await authService.login(
            usernameOrEmail,
            password
        );

        return res.status(200).json({
            message: "Đăng nhập thành công",
            data: result,
        });
    } catch (error) {
        return handleControllerError(res, error, 401, "INVALID_CREDENTIALS");
    }
};

export const refresh = async (req: Request, res: Response) => {
    try {
        const refreshToken = req.body?.refreshToken;
        const result = await authService.refreshAccessToken(refreshToken);
        return res.status(200).json({
            message: "Làm mới phiên thành công",
            data: result,
        });
    } catch (error) {
        return handleControllerError(res, error, 401, "REFRESH_TOKEN_EXPIRED");
    }
};

export const logout = async (req: Request, res: Response) => {
    try {
        const refreshToken = req.body?.refreshToken as string | undefined;
        let userId: string | undefined;
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith("Bearer ")) {
            try {
                const payload = verifyAccessToken(authHeader.split(" ")[1]);
                userId = payload.userId;
            } catch {
                // Ignore expired access token during logout
            }
        }
        await authService.logout(refreshToken, userId);
        return res.status(200).json({
            message: "Đăng xuất thành công",
        });
    } catch (error) {
        return handleControllerError(res, error, 400, "LOGOUT_FAILED");
    }
};

export const importUsers = async (
    req: Request,
    res: Response
) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                message: "Excel file is required",
            });
        }

        const workbook =
            XLSX.read(req.file.buffer, {
                type: "buffer",
            });

        const sheetName =
            workbook.SheetNames[0];

        const sheet =
            workbook.Sheets[sheetName];

        const rows =
            XLSX.utils.sheet_to_json<any>(
                sheet
            );

        const success: any[] = [];
        const errors: any[] = [];

        for (
            let i = 0;
            i < rows.length;
            i++
        ) {
            const row = rows[i];

            try {
                if (
                    !row.username ||
                    !row.email ||
                    !row.password ||
                    !row.role ||
                    !row.fullName
                ) {
                    throw new Error(
                        "Missing required fields"
                    );
                }

                if (
                    ![
                        "STUDENT",
                        "TEACHER",
                    ].includes(row.role)
                ) {
                    throw new Error(
                        "Role must be STUDENT or TEACHER"
                    );
                }

                const existing =
                    await prisma.user.findFirst({
                        where: {
                            OR: [
                                {
                                    username:
                                        row.username,
                                },
                                {
                                    email: row.email,
                                },
                            ],
                        },
                    });

                if (existing) {
                    throw new Error(
                        "Username or email already exists"
                    );
                }

                if (
                    row.role === "STUDENT" &&
                    !row.studentCode
                ) {
                    throw new Error(
                        "studentCode is required"
                    );
                }

                if (
                    row.role === "TEACHER" &&
                    !row.teacherCode
                ) {
                    throw new Error(
                        "teacherCode is required"
                    );
                }

                const passwordHash =
                    await hashPassword(
                        String(row.password)
                    );

                const user =
                    await prisma.$transaction(
                        async (tx: any) => {
                            const newUser =
                                await tx.user.create({
                                    data: {
                                        username:
                                            String(row.username),
                                        email:
                                            String(row.email),
                                        passwordHash,
                                        role: row.role,
                                    },
                                });

                            await tx.userProfile.create({
                                data: {
                                    userId:
                                        newUser.id,
                                    fullName:
                                        String(
                                            row.fullName
                                        ),
                                    phone: row.phone
                                        ? String(row.phone)
                                        : undefined,
                                },
                            });

                            if (
                                row.role ===
                                "STUDENT"
                            ) {
                                await tx.student.create({
                                    data: {
                                        userId:
                                            newUser.id,
                                        studentCode:
                                            String(
                                                row.studentCode
                                            ),
                                    },
                                });
                            }

                            if (
                                row.role ===
                                "TEACHER"
                            ) {
                                await tx.teacher.create({
                                    data: {
                                        userId:
                                            newUser.id,
                                        teacherCode:
                                            String(
                                                row.teacherCode
                                            ),
                                        specialization:
                                            row.specialization
                                                ? String(
                                                    row.specialization
                                                )
                                                : undefined,
                                    },
                                });
                            }

                            return newUser;
                        }
                    );

                success.push({
                    row: i + 2,
                    username:
                        user.username,
                });
            } catch (error) {
                errors.push({
                    row: i + 2,
                    username:
                        row.username,
                    message:
                        error instanceof Error
                            ? error.message
                            : "Unknown error",
                });
            }
        }

        return res.status(200).json({
            message:
                "Import completed",
            total: rows.length,
            success: success.length,
            failed: errors.length,
            successRows: success,
            errors,
        });
    } catch (error) {
        return res.status(500).json({
            message:
                "Failed to process Excel file",
        });
    }
};

export const importStudents = async (req: Request, res: Response) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "Excel file is required" });
        }
        
        const enrollmentYearStr = req.body.enrollmentYear || req.query.enrollmentYear || new Date().getFullYear().toString();
        const yearPrefix = enrollmentYearStr.slice(-2);

        const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        
        // Read with raw: false to get formatted strings for dates if possible
        const rows = XLSX.utils.sheet_to_json<any>(sheet, { raw: false });

        const success: any[] = [];
        const errors: any[] = [];
        
        const seqMap: { [prefix: string]: number } = {};

        const allMajors = await prisma.major.findMany();
        const majorMap = new Map<string, any>(allMajors.map((m: any) => [String(m.code), m]));

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            try {
                if (!row.fullName || !row.dateOfBirth || !row.email || !row.majorCode) {
                    throw new Error("Missing required fields (fullName, dateOfBirth, email, majorCode)");
                }

                const majorCode = String(row.majorCode);
                const major = majorMap.get(majorCode);
                if (!major) {
                    throw new Error(`Major code ${majorCode} not found in system`);
                }

                const existing = await prisma.user.findFirst({
                    where: { email: String(row.email) }
                });
                if (existing) {
                    throw new Error(`Email ${row.email} already exists`);
                }

                const majorSuffix = majorCode.length >= 3 ? majorCode.slice(-3) : majorCode.padStart(3, '0');
                const studentCodePrefix = `${yearPrefix}${majorSuffix}`;
                
                if (seqMap[studentCodePrefix] === undefined) {
                    const lastStudent = await prisma.student.findFirst({
                        where: { studentCode: { startsWith: studentCodePrefix } },
                        orderBy: { studentCode: 'desc' }
                    });
                    
                    if (lastStudent) {
                        const seqStr = lastStudent.studentCode.replace(studentCodePrefix, '');
                        const seq = parseInt(seqStr);
                        seqMap[studentCodePrefix] = isNaN(seq) ? 0 : seq;
                    } else {
                        seqMap[studentCodePrefix] = 0;
                    }
                }
                
                seqMap[studentCodePrefix]++;
                const sequenceNum = seqMap[studentCodePrefix].toString().padStart(3, '0');
                const studentCode = `${studentCodePrefix}${sequenceNum}`;

                let dobString = String(row.dateOfBirth);
                let defaultPassword = "password123";
                
                let cleanDob = dobString.replace(/[\/\\]/g, '-');
                const parts = cleanDob.split('-');
                if (parts.length === 3) {
                    if (parts[0].length === 4) {
                        defaultPassword = `${parts[2].padStart(2, '0')}${parts[1].padStart(2, '0')}${parts[0]}`;
                    } else if (parts[2].length === 4) {
                        defaultPassword = `${parts[0].padStart(2, '0')}${parts[1].padStart(2, '0')}${parts[2]}`;
                    } else {
                        defaultPassword = dobString.replace(/\D/g, '').substring(0, 8);
                    }
                } else {
                    defaultPassword = dobString.replace(/\D/g, '').substring(0, 8) || "password123";
                }

                const passwordHash = await hashPassword(defaultPassword);
                
                let dobDate: Date | null = null;
                const parsedDate = new Date(dobString);
                if (!isNaN(parsedDate.getTime())) {
                    dobDate = parsedDate;
                } else if (parts.length === 3 && parts[2].length === 4) {
                    // DD-MM-YYYY fallback
                    dobDate = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
                }

                const user = await prisma.$transaction(async (tx: any) => {
                    const createdUser = await tx.user.create({
                        data: {
                            username: studentCode,
                            email: String(row.email),
                            passwordHash: passwordHash,
                            role: "STUDENT",
                        }
                    });

                    await tx.userProfile.create({
                        data: {
                            userId: createdUser.id,
                            fullName: String(row.fullName),
                            dateOfBirth: dobDate,
                            gender: row.gender ? String(row.gender).toUpperCase() : null,
                            phone: row.phone ? String(row.phone) : null,
                            address: row.address ? String(row.address) : null,
                        }
                    });

                    await tx.student.create({
                        data: {
                            userId: createdUser.id,
                            studentCode: studentCode,
                            cohort: row.cohort ? String(row.cohort) : null,
                            majorId: major.id,
                            enrollmentDate: new Date(),
                            status: "ACTIVE"
                        }
                    });

                    return createdUser;
                });

                success.push({ row: i + 2, studentCode, email: row.email, defaultPassword });
            } catch (err: any) {
                errors.push({ row: i + 2, email: row.email, message: err.message });
            }
        }

        return res.status(200).json({
            message: "Student import completed",
            total: rows.length,
            success: success.length,
            failed: errors.length,
            successRows: success,
            errors,
        });

    } catch (error: any) {
        return res.status(500).json({ message: error.message });
    }
};

const mapAcademicDegree = (raw?: string): "BACHELOR" | "MASTER" | "PHD" | "ASSOC_PROF" | "PROFESSOR" => {
    if (!raw || !String(raw).trim()) return "MASTER";
    const val = String(raw).trim().toLowerCase();
    if (["bachelor", "cử nhân", "cu nhan", "đại học", "dai hoc", "cn"].includes(val)) return "BACHELOR";
    if (["master", "thạc sĩ", "thac si", "ths"].includes(val)) return "MASTER";
    if (["phd", "tiến sĩ", "tien si", "ts", "doctor", "dr"].includes(val)) return "PHD";
    if (["assoc_prof", "assoc. prof", "phó giáo sư", "pho giao su", "pgs"].includes(val)) return "ASSOC_PROF";
    if (["professor", "giáo sư", "giao su", "gs"].includes(val)) return "PROFESSOR";
    throw new Error(`Học vị không hợp lệ: "${raw}". Chấp nhận: Cử nhân/BACHELOR, Thạc sĩ/MASTER, Tiến sĩ/PHD, Phó giáo sư/ASSOC_PROF, Giáo sư/PROFESSOR`);
};

const mapTeacherPosition = (raw?: string): "LECTURER" | "HEAD_OF_DEPARTMENT" | "VICE_DEAN" | "DEAN" => {
    if (!raw || !String(raw).trim()) return "LECTURER";
    const val = String(raw).trim().toLowerCase();
    if (["lecturer", "giảng viên", "giang vien", "gv"].includes(val)) return "LECTURER";
    if (["head_of_department", "trưởng bộ môn", "truong bo mon", "trưởng bm", "truong bm", "tbm"].includes(val)) return "HEAD_OF_DEPARTMENT";
    if (["vice_dean", "phó khoa", "pho khoa", "phó trưởng khoa", "pho truong khoa"].includes(val)) return "VICE_DEAN";
    if (["dean", "trưởng khoa", "truong khoa"].includes(val)) return "DEAN";
    throw new Error(`Chức vụ không hợp lệ: "${raw}". Chấp nhận: LECTURER, HEAD_OF_DEPARTMENT, VICE_DEAN, DEAN`);
};

const mapContractType = (raw?: string): "FULL_TIME" | "VISITING" => {
    if (!raw || !String(raw).trim()) return "FULL_TIME";
    const val = String(raw).trim().toLowerCase();
    if (["full_time", "fulltime", "full-time", "cơ hữu", "co huu", "toàn thời gian", "biên chế"].includes(val)) return "FULL_TIME";
    if (["visiting", "part_time", "thỉnh giảng", "thinh giang", "mời giảng", "moi giang"].includes(val)) return "VISITING";
    throw new Error(`Loại hợp đồng không hợp lệ: "${raw}". Chấp nhận: Cơ hữu/FULL_TIME, Thỉnh giảng/VISITING`);
};

const parseDobAndPassword = (rawDob?: string): { dobDate: Date | null; defaultPassword: string } => {
    if (!rawDob || !String(rawDob).trim()) {
        return { dobDate: null, defaultPassword: "teacher123" };
    }
    const dobString = String(rawDob).trim();
    const cleanDob = dobString.replace(/[\/\\]/g, "-");
    const parts = cleanDob.split("-");
    let defaultPassword = "teacher123";
    let dobDate: Date | null = null;

    if (parts.length === 3) {
        if (parts[0].length === 4) {
            defaultPassword = `${parts[2].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[0]}`;
            const d = new Date(`${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`);
            if (!isNaN(d.getTime())) dobDate = d;
        } else if (parts[2].length === 4) {
            defaultPassword = `${parts[0].padStart(2, "0")}${parts[1].padStart(2, "0")}${parts[2]}`;
            const d = new Date(`${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`);
            if (!isNaN(d.getTime())) dobDate = d;
        } else {
            defaultPassword = dobString.replace(/\D/g, "").substring(0, 8) || "teacher123";
        }
    } else {
        const parsed = new Date(dobString);
        if (!isNaN(parsed.getTime())) dobDate = parsed;
        defaultPassword = dobString.replace(/\D/g, "").substring(0, 8) || "teacher123";
    }

    return { dobDate, defaultPassword };
};

export const importTeachers = async (req: Request, res: Response) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: "Excel file is required" });
        }

        const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<any>(sheet, { raw: false });

        const [allFaculties, allDepartments] = await Promise.all([
            prisma.faculty.findMany(),
            prisma.department.findMany(),
        ]);

        const facultyMap = new Map(allFaculties.map((f) => [f.code.trim().toUpperCase(), f]));
        const departmentMap = new Map(allDepartments.map((d) => [d.code.trim().toUpperCase(), d]));

        const success: any[] = [];
        const errors: any[] = [];

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            try {
                const employeeCode = row.employeeCode ? String(row.employeeCode).trim() : "";
                const fullName = row.fullName ? String(row.fullName).trim() : "";
                const email = row.email ? String(row.email).trim() : "";
                const facultyCode = row.facultyCode ? String(row.facultyCode).trim().toUpperCase() : "";
                const departmentCode = row.departmentCode ? String(row.departmentCode).trim().toUpperCase() : "";

                if (!employeeCode || !fullName || !email || !facultyCode || !departmentCode) {
                    throw new Error("Thiếu trường bắt buộc (employeeCode, fullName, email, facultyCode, departmentCode)");
                }

                const faculty = facultyMap.get(facultyCode);
                if (!faculty) {
                    throw new Error(`Mã Khoa "${facultyCode}" không tồn tại trong hệ thống`);
                }

                const department = departmentMap.get(departmentCode);
                if (!department) {
                    throw new Error(`Mã Bộ môn "${departmentCode}" không tồn tại trong hệ thống`);
                }

                if (department.facultyId !== faculty.id) {
                    throw new Error(`Bộ môn "${departmentCode}" không thuộc Khoa "${facultyCode}"`);
                }

                const academicDegree = mapAcademicDegree(row.academicTitle);
                const position = mapTeacherPosition(row.position);
                const contractType = mapContractType(row.contractType);

                const [existingUser, existingTeacher] = await Promise.all([
                    prisma.user.findFirst({
                        where: {
                            OR: [{ email }, { username: employeeCode }],
                        },
                    }),
                    prisma.teacher.findUnique({
                        where: { teacherCode: employeeCode },
                    }),
                ]);

                if (existingUser) {
                    throw new Error(`Email "${email}" hoặc Username "${employeeCode}" đã tồn tại`);
                }
                if (existingTeacher) {
                    throw new Error(`Mã giảng viên "${employeeCode}" đã tồn tại`);
                }

                const { dobDate, defaultPassword } = parseDobAndPassword(row.dateOfBirth);
                const passwordHash = await hashPassword(defaultPassword);

                const createdTeacher = await prisma.$transaction(async (tx) => {
                    const createdUser = await tx.user.create({
                        data: {
                            username: employeeCode,
                            email,
                            passwordHash,
                            role: "TEACHER",
                            status: "ACTIVE",
                        },
                    });

                    await tx.userProfile.create({
                        data: {
                            userId: createdUser.id,
                            fullName,
                            dateOfBirth: dobDate,
                            phone: row.phone ? String(row.phone).trim() : null,
                        },
                    });

                    const teacher = await tx.teacher.create({
                        data: {
                            userId: createdUser.id,
                            teacherCode: employeeCode,
                            facultyId: faculty.id,
                            departmentId: department.id,
                            specialization: department.name,
                            academicDegree,
                            position,
                            contractType,
                            hireDate: new Date(),
                            status: "ACTIVE",
                        },
                    });

                    if (position === "HEAD_OF_DEPARTMENT" && !department.headId) {
                        await tx.department.update({
                            where: { id: department.id },
                            data: { headId: teacher.id },
                        });
                        department.headId = teacher.id;
                    } else if (position === "DEAN" && !faculty.deanId) {
                        await tx.faculty.update({
                            where: { id: faculty.id },
                            data: { deanId: teacher.id },
                        });
                        faculty.deanId = teacher.id;
                    } else if (position === "VICE_DEAN" && !faculty.viceDeanId) {
                        await tx.faculty.update({
                            where: { id: faculty.id },
                            data: { viceDeanId: teacher.id },
                        });
                        faculty.viceDeanId = teacher.id;
                    }

                    return teacher;
                });

                success.push({
                    row: i + 2,
                    employeeCode,
                    teacherId: createdTeacher.id,
                    email,
                    facultyCode,
                    departmentCode,
                    academicDegree,
                    position,
                    contractType,
                    defaultPassword,
                });
            } catch (err: any) {
                errors.push({
                    row: i + 2,
                    employeeCode: row.employeeCode,
                    email: row.email,
                    message: err.message,
                });
            }
        }

        return res.status(200).json({
            message: "Teacher import completed",
            total: rows.length,
            success: success.length,
            failed: errors.length,
            successRows: success,
            errors,
        });
    } catch (error: any) {
        return res.status(500).json({ message: error.message });
    }
};

export const downloadImportTeachersTemplate = async (_req: Request, res: Response) => {
    const sampleRows = [
        {
            employeeCode: "GV202501",
            fullName: "Nguyễn Minh Anh",
            dateOfBirth: "15/08/1988",
            email: "minhanh@preskool.edu.vn",
            phone: "0901234567",
            facultyCode: "FIT",
            departmentCode: "SE",
            academicTitle: "Tiến sĩ",
            position: "LECTURER",
            contractType: "FULL_TIME",
        },
        {
            employeeCode: "GV202502",
            fullName: "Trần Quốc Khánh",
            dateOfBirth: "20/11/1982",
            email: "quockhanh@preskool.edu.vn",
            phone: "0912345678",
            facultyCode: "FIT",
            departmentCode: "IS",
            academicTitle: "MASTER",
            position: "HEAD_OF_DEPARTMENT",
            contractType: "VISITING",
        },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Teachers");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    res.setHeader("Content-Disposition", 'attachment; filename="import_teachers_template.xlsx"');
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    return res.status(200).send(buffer);
};