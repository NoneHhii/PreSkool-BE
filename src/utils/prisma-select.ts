import type { TeacherPosition } from "@prisma/client";

/**
 * Explicit Prisma select for User relations so sensitive fields (e.g., passwordHash)
 * are never fetched or serialized in API responses.
 */
export const SAFE_USER_SELECT = {
    id: true,
    username: true,
    email: true,
    role: true,
    status: true,
    isAuditor: true,
    presenceStatus: true,
    lastSeenAt: true,
    profile: true,
} as const;

const LEADERSHIP_PRIORITY: TeacherPosition[] = [
    "DEAN",
    "VICE_DEAN",
    "HEAD_OF_DEPARTMENT",
    "LECTURER",
];

/**
 * Derives a teacher's effective positions and faculty/department scope by combining
 * their stored Teacher.position with actual Faculty/Department leadership relations
 * (deanOfFaculty, viceDeanOfFaculty, headedDepartment).
 */
export function resolveEffectiveTeacherLeadership(teacher: {
    position: TeacherPosition;
    facultyId: string | null;
    departmentId: string | null;
    deanOfFaculty?: { id: string } | null;
    viceDeanOfFaculty?: { id: string } | null;
    headedDepartment?: { id: string; facultyId?: string | null } | null;
}) {
    const positionSet = new Set<TeacherPosition>([teacher.position]);
    if (teacher.deanOfFaculty) positionSet.add("DEAN");
    if (teacher.viceDeanOfFaculty) positionSet.add("VICE_DEAN");
    if (teacher.headedDepartment) positionSet.add("HEAD_OF_DEPARTMENT");

    const effectivePositions = Array.from(positionSet);
    const highestPosition =
        LEADERSHIP_PRIORITY.find((p) => positionSet.has(p)) ?? teacher.position;

    const effectiveFacultyId =
        teacher.deanOfFaculty?.id ??
        teacher.viceDeanOfFaculty?.id ??
        teacher.headedDepartment?.facultyId ??
        teacher.facultyId ??
        null;

    const effectiveDepartmentId =
        teacher.headedDepartment?.id ?? teacher.departmentId ?? null;

    return {
        position: highestPosition,
        effectivePositions,
        facultyId: effectiveFacultyId,
        departmentId: effectiveDepartmentId,
        deanFacultyId: teacher.deanOfFaculty?.id ?? null,
        viceDeanFacultyId: teacher.viceDeanOfFaculty?.id ?? null,
        headedDepartmentId: teacher.headedDepartment?.id ?? null,
    };
}

/**
 * Recursively strips sensitive keys like `passwordHash` from JSON response payloads.
 */
export function stripSensitiveKeys<T>(value: T, seen = new WeakSet<object>()): T {
    if (value === null || value === undefined || typeof value !== "object") {
        return value;
    }
    if (value instanceof Date || Buffer.isBuffer(value)) {
        return value;
    }
    if (seen.has(value as object)) {
        return value;
    }
    seen.add(value as object);

    if (Array.isArray(value)) {
        return value.map((item) => stripSensitiveKeys(item, seen)) as unknown as T;
    }

    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const key of Object.keys(input)) {
        if (key === "passwordHash") continue;
        output[key] = stripSensitiveKeys(input[key], seen);
    }
    return output as T;
}
