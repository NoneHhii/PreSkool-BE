import prisma from "../../config/prisma.ts";
import { hashPassword, comparePassword } from "../../utils/password.ts";
import { resolveEffectiveTeacherLeadership } from "../../utils/prisma-select.ts";
import type { AcademicDegree, ContractType, TeacherPosition } from "@prisma/client";

interface createUserInput {
    username: string;
    email: string;
    password: string;
    role: "STUDENT" | "TEACHER";
    fullName: string;
    phone?: string;

    studentCode?: string;

    teacherCode?: string;
    specialization?: string;
    facultyId?: string;
    departmentId?: string;
    academicDegree?: AcademicDegree;
    position?: TeacherPosition;
    contractType?: ContractType;
    maxTeachingHours?: number;
}

export const createUser = async (data: createUserInput) => {
    const existingUser = await prisma.user.findFirst({
        where: {
            OR: [
                { username: data.username },
                { email: data.email },
            ],
        },
    });

    if (existingUser) {
        throw new Error("Username or email already exists");
    }

    if (data.role === "STUDENT" && !data.studentCode) {
        throw new Error("studentCode is required for student");
    }

    if (data.role === "TEACHER" && !data.teacherCode) {
        throw new Error("teacherCode is required for teacher");
    }

    if (data.role === "TEACHER" && data.departmentId) {
        const dept = await prisma.department.findUnique({ where: { id: data.departmentId } });
        if (!dept) throw new Error("Department not found");
        if (data.facultyId && dept.facultyId !== data.facultyId) {
            throw new Error("Department does not belong to the specified faculty");
        }
        if (!data.facultyId) data.facultyId = dept.facultyId;
    }

    const passwordHash = await hashPassword(data.password);

    const user = await prisma.$transaction(async (tx: any) => {
        const newUser = await tx.user.create({
            data: {
                username: data.username,
                email: data.email,
                passwordHash,
                role: data.role,
            },
        });

        await tx.userProfile.create({
            data: {
                userId: newUser.id,
                fullName: data.fullName,
                phone: data.phone,
            },
        });

        if (data.role === "STUDENT") {
            await tx.student.create({
                data: {
                    userId: newUser.id,
                    studentCode: data.studentCode!,
                },
            });
        }

        if (data.role === "TEACHER") {
            await tx.teacher.create({
                data: {
                    userId: newUser.id,
                    teacherCode: data.teacherCode!,
                    specialization: data.specialization,
                    facultyId: data.facultyId,
                    departmentId: data.departmentId,
                    academicDegree: data.academicDegree ?? "MASTER",
                    position: data.position ?? "LECTURER",
                    contractType: data.contractType ?? "FULL_TIME",
                    maxTeachingHours: data.maxTeachingHours ?? 270,
                },
            });
        }

        return newUser;
    });

    return {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
    };
};

export const getMyProfile = async (userId: string) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            profile: true,
            student: {
                include: {
                    major: { select: { id: true, code: true, name: true } },
                    homeroomClass: {
                        select: {
                            id: true,
                            code: true,
                            name: true,
                            advisor: {
                                select: {
                                    id: true,
                                    teacherCode: true,
                                    user: {
                                        select: {
                                            email: true,
                                            profile: { select: { fullName: true, phone: true } },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            teacher: {
                include: {
                    faculty: { select: { id: true, code: true, name: true } },
                    department: { select: { id: true, code: true, name: true } },
                    deanOfFaculty: { select: { id: true, code: true, name: true } },
                    viceDeanOfFaculty: { select: { id: true, code: true, name: true } },
                    headedDepartment: { select: { id: true, code: true, name: true, facultyId: true } },
                    qualifiedCourses: {
                        include: {
                            course: { select: { id: true, code: true, name: true, credits: true } }
                        }
                    }
                }
            },
        },
    });

    if (!user) {
        throw new Error("Không tìm thấy người dùng");
    }
    if (user.status !== "ACTIVE") {
        throw new Error("Tài khoản đã bị khóa hoặc ngừng hoạt động");
    }

    const { passwordHash, ...userWithoutPassword } = user;
    if (userWithoutPassword.teacher) {
        const t: any = userWithoutPassword.teacher;
        (userWithoutPassword as any).teacher = {
            ...t,
            ...resolveEffectiveTeacherLeadership(t),
            faculty: t.deanOfFaculty ?? t.viceDeanOfFaculty ?? t.faculty,
        };
    }
    if (userWithoutPassword.student) {
        const s: any = userWithoutPassword.student;
        const normalizedStatus = s.status === "STUDYING" ? "ACTIVE" : s.status;
        const adv = s.homeroomClass?.advisor;
        return {
            ...userWithoutPassword,
            student: {
                ...s,
                status: normalizedStatus,
                homeroomClass: s.homeroomClass
                    ? {
                          id: s.homeroomClass.id,
                          code: s.homeroomClass.code,
                          name: s.homeroomClass.name,
                          advisor: adv
                              ? {
                                    id: adv.id,
                                    teacherCode: adv.teacherCode,
                                    fullName: adv.user?.profile?.fullName || adv.teacherCode,
                                    email: adv.user?.email || null,
                                    phone: adv.user?.profile?.phone || null,
                                }
                              : null,
                      }
                    : null,
            },
        };
    }
    return userWithoutPassword;
};

export const updateMyProfile = async (userId: string, data: any) => {
    const profile = await prisma.userProfile.update({
        where: { userId },
        data: {
            fullName: data.fullName,
            phone: data.phone,
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
            gender: data.gender,
            address: data.address,
            avatarUrl: data.avatarUrl,
        },
    });
    return profile;
};

export const changeMyPassword = async (userId: string, data: any) => {
    const user = await prisma.user.findUnique({
        where: { id: userId },
    });

    if (!user) {
        throw new Error("User not found");
    }

    const isPasswordValid = await comparePassword(
        data.oldPassword,
        user.passwordHash
    );

    if (!isPasswordValid) {
        throw new Error("Invalid old password");
    }

    const passwordHash = await hashPassword(data.newPassword);

    await prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
    });

    return true;
};
