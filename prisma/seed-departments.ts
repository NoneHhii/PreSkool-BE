import 'dotenv/config';
import prisma from '../src/config/prisma.ts';
import type { AcademicDegree, ContractType, TeacherPosition } from '@prisma/client';

/**
 * Idempotent script to auto-generate Departments under existing Faculties,
 * link Courses to Departments, assign existing Teachers to Departments/Positions/Degrees/QualifiedCourses,
 * and backfill Class.departmentId from Course.departmentId.
 */
async function main() {
    const faculties = await prisma.faculty.findMany();
    const facultyByCode = new Map(faculties.map((f) => [f.code, f]));

    const departmentSpecs = [
        {
            code: 'SE',
            name: 'Bộ môn Kỹ thuật Phần mềm',
            description: 'Phụ trách các học phần Lập trình, Cấu trúc dữ liệu, Công nghệ phần mềm',
            facultyCode: 'FIT',
            courseCodes: ['CS101', 'IT202'],
        },
        {
            code: 'IS',
            name: 'Bộ môn Hệ thống Thông tin & Cơ sở dữ liệu',
            description: 'Phụ trách Cơ sở dữ liệu, Hệ thống thông tin và Khoa học cơ bản CNTT',
            facultyCode: 'FIT',
            courseCodes: ['IT201', 'MATH101', 'MATH102'],
        },
        {
            code: 'BA_MKT',
            name: 'Bộ môn Quản trị & Marketing',
            description: 'Phụ trách Quản trị học, Marketing, Lý luận & Pháp luật kinh doanh',
            facultyCode: 'FBA',
            courseCodes: ['BUS101', 'MKT101', 'POL101', 'LAW101'],
        },
        {
            code: 'EC',
            name: 'Bộ môn Thương mại Điện tử',
            description: 'Phụ trách Thương mại điện tử và Kinh doanh số',
            facultyCode: 'FBA',
            courseCodes: ['EC101'],
        },
        {
            code: 'ENG',
            name: 'Bộ môn Tiếng Anh',
            description: 'Phụ trách các học phần Tiếng Anh đại cương và chuyên ngành',
            facultyCode: 'FLA',
            courseCodes: ['ENG101', 'ENG102'],
        },
        {
            code: 'AF',
            name: 'Bộ môn Tài chính - Kế toán',
            description: 'Phụ trách Tài chính ngân hàng, Kế toán, Kiểm toán',
            facultyCode: 'FAF',
            courseCodes: [],
        },
        {
            code: 'EE',
            name: 'Bộ môn Kỹ thuật Điện & Tự động hóa',
            description: 'Phụ trách Điện - Điện tử và Điều khiển tự động hóa',
            facultyCode: 'FEE',
            courseCodes: [],
        },
    ];

    const deptByCode = new Map<string, any>();

    for (const spec of departmentSpecs) {
        const faculty = facultyByCode.get(spec.facultyCode);
        if (!faculty) continue;

        const dept = await prisma.department.upsert({
            where: { code: spec.code },
            update: {
                name: spec.name,
                description: spec.description,
                facultyId: faculty.id,
            },
            create: {
                code: spec.code,
                name: spec.name,
                description: spec.description,
                facultyId: faculty.id,
            },
        });
        deptByCode.set(spec.code, dept);

        if (spec.courseCodes.length > 0) {
            await prisma.course.updateMany({
                where: { code: { in: spec.courseCodes } },
                data: { departmentId: dept.id },
            });
        }
    }

    // Map existing teachers GV202401..GV202410 across Departments & Positions
    const teacherAssignments: Record<
        string,
        {
            deptCode: string;
            degree: AcademicDegree;
            position: TeacherPosition;
            contractType: ContractType;
            maxHours: number;
            extraCourseCodes?: string[];
        }
    > = {
        GV202401: { deptCode: 'SE', degree: 'ASSOC_PROF', position: 'DEAN', contractType: 'FULL_TIME', maxHours: 270 },
        GV202402: { deptCode: 'SE', degree: 'PHD', position: 'HEAD_OF_DEPARTMENT', contractType: 'FULL_TIME', maxHours: 270 },
        GV202403: { deptCode: 'IS', degree: 'PHD', position: 'HEAD_OF_DEPARTMENT', contractType: 'FULL_TIME', maxHours: 270 },
        GV202404: { deptCode: 'IS', degree: 'MASTER', position: 'LECTURER', contractType: 'FULL_TIME', maxHours: 270 },
        GV202405: { deptCode: 'BA_MKT', degree: 'PHD', position: 'DEAN', contractType: 'FULL_TIME', maxHours: 270 },
        GV202406: { deptCode: 'BA_MKT', degree: 'MASTER', position: 'HEAD_OF_DEPARTMENT', contractType: 'FULL_TIME', maxHours: 270 },
        GV202407: { deptCode: 'EC', degree: 'PHD', position: 'HEAD_OF_DEPARTMENT', contractType: 'FULL_TIME', maxHours: 270 },
        GV202408: { deptCode: 'ENG', degree: 'PHD', position: 'DEAN', contractType: 'FULL_TIME', maxHours: 270 },
        GV202409: { deptCode: 'ENG', degree: 'MASTER', position: 'HEAD_OF_DEPARTMENT', contractType: 'FULL_TIME', maxHours: 270 },
        GV202410: { deptCode: 'SE', degree: 'MASTER', position: 'LECTURER', contractType: 'VISITING', maxHours: 180, extraCourseCodes: ['IT201'] },
    };

    const allCourses = await prisma.course.findMany();
    const courseByCode = new Map(allCourses.map((c) => [c.code, c]));
    const teachers = await prisma.teacher.findMany({ orderBy: { teacherCode: 'asc' } });

    for (const teacher of teachers) {
        const cfg = teacherAssignments[teacher.teacherCode];
        const dept = cfg ? deptByCode.get(cfg.deptCode) : Array.from(deptByCode.values())[0];
        if (!dept) continue;

        const position: TeacherPosition = cfg?.position ?? 'LECTURER';
        const degree: AcademicDegree = cfg?.degree ?? 'MASTER';
        const contractType: ContractType = cfg?.contractType ?? 'FULL_TIME';
        const maxTeachingHours = cfg?.maxHours ?? 270;

        await prisma.teacher.update({
            where: { id: teacher.id },
            data: {
                facultyId: dept.facultyId,
                departmentId: dept.id,
                specialization: dept.name,
                academicDegree: degree,
                position,
                contractType,
                maxTeachingHours,
            },
        });

        if (position === 'HEAD_OF_DEPARTMENT') {
            await prisma.department.update({
                where: { id: dept.id },
                data: { headId: teacher.id },
            });
        } else if (position === 'DEAN') {
            await prisma.faculty.update({
                where: { id: dept.facultyId },
                data: { deanId: teacher.id },
            });
        }

        // Link qualifiedCourses: all courses in teacher's department + extraCourseCodes
        const deptCourses = allCourses.filter((c) => c.departmentId === dept.id);
        const extraCourses = (cfg?.extraCourseCodes ?? [])
            .map((code) => courseByCode.get(code))
            .filter(Boolean);
        const qualified = [...deptCourses, ...extraCourses];

        for (const c of qualified) {
            if (!c) continue;
            await prisma.teacherQualifiedCourse.upsert({
                where: { teacherId_courseId: { teacherId: teacher.id, courseId: c.id } },
                update: {},
                create: { teacherId: teacher.id, courseId: c.id },
            });
        }
    }

    // Backfill Class.departmentId from Course.departmentId for existing classes
    const classes = await prisma.class.findMany({ include: { course: true } });
    for (const cls of classes) {
        if (!cls.departmentId && cls.course.departmentId) {
            await prisma.class.update({
                where: { id: cls.id },
                data: { departmentId: cls.course.departmentId },
            });
        }
    }

    console.log('✅ Seeded Departments, Course mappings, Teacher assignments, and Class departments successfully!');
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
