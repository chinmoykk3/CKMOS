/**
 * CKMOS synthetic development seed generator.
 * Default: 1,000 students (override via SEED_STUDENT_COUNT=5000 for load-test profile).
 * Uses deterministic synthetic data only — never real student/staff records.
 */
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password';

const prisma = new PrismaClient();

const TENANT_SLUG = process.env.DEFAULT_TENANT_SLUG || 'ckmos-demo';
const STUDENT_COUNT = Math.max(1, Number(process.env.SEED_STUDENT_COUNT || '1000'));
const CHUNK_SIZE = 200;

const PERM_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@ckmos.edu').toLowerCase();
const PERM_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
const PERM_TEACHER_EMAIL = (process.env.SEED_TEACHER_EMAIL || 'teacher@ckmos.edu').toLowerCase();
const PERM_TEACHER_PASSWORD = process.env.SEED_TEACHER_PASSWORD || 'Teacher@12345';
const PERM_STUDENT_EMAIL = (process.env.SEED_STUDENT_EMAIL || 'student@ckmos.edu').toLowerCase();
const PERM_STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'Student@12345';

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Diya', 'Kabir', 'Meera', 'Vikram', 'Sneha',
  'Arjun', 'Priya', 'Karthik', 'Nisha', 'Siddharth', 'Riya', 'Dev', 'Kavya',
  'Aditya', 'Tanvi', 'Nikhil', 'Isha', 'Harsh', 'Pooja', 'Manav', 'Shruti',
];

const LAST_NAMES = [
  'Sharma', 'Patel', 'Nair', 'Reddy', 'Iyer', 'Verma', 'Kulkarni', 'Gupta',
  'Mehta', 'Rao', 'Joshi', 'Banerjee', 'Deshmukh', 'Menon', 'Kapoor', 'Sinha',
];

async function main() {
  const rand = mulberry32(20261229);
  console.log(`Seeding CKMOS tenant "${TENANT_SLUG}" with ${STUDENT_COUNT} synthetic students...`);

  const tenant = await prisma.tenant.upsert({
    where: { slug: TENANT_SLUG },
    update: {},
    create: {
      slug: TENANT_SLUG,
      name: 'CKMOS Institute of Technology (Demo)',
    },
  });

  await prisma.institutionSettings.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      tenantId: tenant.id,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      attendanceThresholdPct: 75,
      academicYearLabel: '2026-27',
    },
  });

  const campus = await prisma.campus.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'MAIN' } },
    update: {},
    create: { tenantId: tenant.id, code: 'MAIN', name: 'Main Campus' },
  });

  const deptSpecs = [
    { code: 'CSE', name: 'Computer Science & Engineering', progCode: 'BTECH-CSE', progName: 'B.Tech Computer Science' },
    { code: 'ECE', name: 'Electronics & Communication', progCode: 'BTECH-ECE', progName: 'B.Tech Electronics' },
    { code: 'ME', name: 'Mechanical Engineering', progCode: 'BTECH-ME', progName: 'B.Tech Mechanical' },
    { code: 'MBA', name: 'Management Studies', progCode: 'MBA-GEN', progName: 'MBA General' },
    { code: 'BBA', name: 'Business Administration', progCode: 'BBA-HON', progName: 'BBA Honours' },
  ];

  const departments = [];
  const programmes = [];
  for (const spec of deptSpecs) {
    const dept = await prisma.department.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: spec.code } },
      update: {},
      create: { tenantId: tenant.id, campusId: campus.id, code: spec.code, name: spec.name },
    });
    const prog = await prisma.programme.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: spec.progCode } },
      update: {},
      create: {
        tenantId: tenant.id,
        departmentId: dept.id,
        code: spec.progCode,
        name: spec.progName,
        durationYrs: spec.code === 'MBA' ? 2 : 4,
      },
    });
    departments.push(dept);
    programmes.push(prog);
  }

  const feeHead = await prisma.feeHead.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'TUITION' } },
    update: {},
    create: { tenantId: tenant.id, code: 'TUITION', name: 'Semester Tuition Fee' },
  });

  const roleCodes = [
    ['SUPER_ADMIN', 'University Super Admin'],
    ['REGISTRAR', 'Registrar'],
    ['HOD', 'Head of Department'],
    ['FACULTY', 'Faculty'],
    ['FINANCE_OFFICER', 'Finance Officer'],
    ['EXAM_CONTROLLER', 'Examination Controller'],
    ['STUDENT', 'Student'],
  ];

  for (const [code, name] of roleCodes) {
    await prisma.role.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code } },
      update: {},
      create: { tenantId: tenant.id, code, name, isSystem: true },
    });
  }

  // Academic year and active term
  const year = await prisma.academicYear.upsert({
    where: { tenantId_label: { tenantId: tenant.id, label: '2026-27' } },
    update: {},
    create: {
      tenantId: tenant.id,
      label: '2026-27',
      startDate: new Date('2026-07-01'),
      endDate: new Date('2027-06-30'),
      isCurrent: true,
    },
  });

  const term = await prisma.academicTerm.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: '2026-ODD' } },
    update: {},
    create: {
      tenantId: tenant.id,
      academicYearId: year.id,
      code: '2026-ODD',
      name: 'Odd Semester 2026',
      startDate: new Date('2026-07-15'),
      endDate: new Date('2026-12-15'),
      isCurrent: true,
    },
  });

  // Seed core courses, section, and course offerings for attendance/timetable dropdowns
  const sectionA = await prisma.section.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'SEC-A' } },
    update: {},
    create: { tenantId: tenant.id, code: 'SEC-A', capacity: 60 },
  });

  const offeringSpecs = [
    { prog: programmes[0], code: 'CS101', title: 'Data Structures & Algorithms', credits: 4 },
    { prog: programmes[1], code: 'EC101', title: 'Digital Signals & Systems', credits: 4 },
    { prog: programmes[2], code: 'ME101', title: 'Engineering Thermodynamics', credits: 3 },
  ];

  const offerings = [];
  for (const spec of offeringSpecs) {
    const course = await prisma.course.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: spec.code } },
      update: {},
      create: {
        tenantId: tenant.id,
        programmeId: spec.prog.id,
        code: spec.code,
        title: spec.title,
        credits: spec.credits,
        semester: 1,
      },
    });
    const offering = await prisma.courseOffering.upsert({
      where: {
        tenantId_courseId_termId_sectionId: {
          tenantId: tenant.id,
          courseId: course.id,
          termId: term.id,
          sectionId: sectionA.id,
        },
      },
      update: {},
      create: {
        tenantId: tenant.id,
        courseId: course.id,
        termId: term.id,
        sectionId: sectionA.id,
        capacity: 60,
      },
    });
    offerings.push(offering);
  }

  // Seed 24 synthetic faculty/staff profiles across departments (idempotent)
  const existingStaff = await prisma.staffProfile.count({ where: { tenantId: tenant.id } });
  if (existingStaff === 0) {
    const designations = [
      'Professor & HOD',
      'Professor',
      'Associate Professor',
      'Assistant Professor',
      'Lecturer & Advisor',
    ];
    const staffRows = [];
    for (let i = 0; i < 24; i++) {
      const dept = departments[i % departments.length];
      const first = FIRST_NAMES[(i * 3) % FIRST_NAMES.length];
      const last = LAST_NAMES[(i * 5) % LAST_NAMES.length];
      const designation = i < departments.length ? designations[0] : designations[1 + (i % 4)];
      staffRows.push({
        tenantId: tenant.id,
        employeeCode: `FAC-${dept.code}-${String(i + 1).padStart(3, '0')}`,
        fullName: `Dr. ${first} ${last}`,
        email: `faculty.${first.toLowerCase()}.${last.toLowerCase()}.${i + 1}@example.edu`,
        departmentId: dept.id,
        designation,
        isActive: true,
      });
    }
    await prisma.staffProfile.createMany({ data: staffRows, skipDuplicates: true });
  }

  // Seed weekly timetable slots across core offerings (idempotent)
  const existingSlots = await prisma.timetableSlot.count({ where: { tenantId: tenant.id } });
  if (existingSlots === 0 && offerings.length >= 3) {
    const slotTemplates = [
      { offering: offerings[0], dayOfWeek: 1, startTime: '09:00', endTime: '10:00', room: 'CS-201', facultyName: 'Dr. Aarav Sharma' },
      { offering: offerings[1], dayOfWeek: 1, startTime: '10:15', endTime: '11:15', room: 'EC-104', facultyName: 'Dr. Diya Nair' },
      { offering: offerings[2], dayOfWeek: 2, startTime: '09:00', endTime: '10:00', room: 'ME-302', facultyName: 'Dr. Vikram Verma' },
      { offering: offerings[0], dayOfWeek: 3, startTime: '11:30', endTime: '12:30', room: 'CS-201', facultyName: 'Dr. Aarav Sharma' },
      { offering: offerings[1], dayOfWeek: 4, startTime: '14:00', endTime: '15:00', room: 'EC-104', facultyName: 'Dr. Diya Nair' },
      { offering: offerings[2], dayOfWeek: 5, startTime: '10:15', endTime: '11:15', room: 'ME-302', facultyName: 'Dr. Vikram Verma' },
    ];
    await prisma.timetableSlot.createMany({
      data: slotTemplates.map((s) => ({
        tenantId: tenant.id,
        courseOfferingId: s.offering.id,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        facultyName: s.facultyName,
      })),
      skipDuplicates: true,
    });
  }

  // Seed students in bounded chunks for speed and low memory
  const existingCount = await prisma.student.count({ where: { tenantId: tenant.id } });
  if (existingCount >= STUDENT_COUNT) {
    console.log(`Already seeded (${existingCount} students found). Skipping student creation.`);
  } else {
    for (let offset = existingCount; offset < STUDENT_COUNT; offset += CHUNK_SIZE) {
      const batchSize = Math.min(CHUNK_SIZE, STUDENT_COUNT - offset);
      const studentRows = [];
      for (let i = 0; i < batchSize; i++) {
        const idx = offset + i + 1;
        const deptIdx = idx % departments.length;
        const dept = departments[deptIdx];
        const prog = programmes[deptIdx];
        const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
        const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
        const semester = (idx % (prog.durationYrs * 2)) + 1;
        // Synthetic attendance clustered around 82% with ~12% below 75% threshold
        const rawAttendance = 62 + rand() * 36;
        const attendancePercent = Number(Math.min(99.5, rawAttendance).toFixed(2));
        const regNo = `CKM26-${dept.code}-${String(idx).padStart(4, '0')}`;

        studentRows.push({
          tenantId: tenant.id,
          registrationNumber: regNo,
          fullName: `${first} ${last}`,
          email: `${first.toLowerCase()}.${last.toLowerCase()}.${idx}@example.edu`,
          departmentId: dept.id,
          programmeId: prog.id,
          semester,
          status: 'ACTIVE',
          attendancePercent,
        });
      }
      await prisma.student.createMany({ data: studentRows, skipDuplicates: true });
    }

    // Create sample tuition invoices (integer paise: ₹45,000 = 4,500,000 paise)
    const students = await prisma.student.findMany({
      where: { tenantId: tenant.id },
      select: { id: true, registrationNumber: true },
      orderBy: { registrationNumber: 'asc' },
    });

    for (let offset = 0; offset < students.length; offset += CHUNK_SIZE) {
      const chunk = students.slice(offset, offset + CHUNK_SIZE);
      const invoiceRows = chunk.map((s, idx) => {
        const globalIdx = offset + idx;
        const amountPaise = BigInt((globalIdx % 5 === 3 ? 65000 : 45000) * 100);
        const isPaid = globalIdx % 10 < 8;
        return {
          tenantId: tenant.id,
          invoiceNo: `INV-26-${String(globalIdx + 1).padStart(5, '0')}`,
          studentId: s.id,
          feeHeadId: feeHead.id,
          amountPaise,
          paidPaise: isPaid ? amountPaise : 0n,
          currency: 'INR',
          dueDate: new Date('2026-09-30'),
          status: isPaid ? 'PAID' : 'OVERDUE',
        };
      });
      await prisma.feeInvoice.createMany({ data: invoiceRows, skipDuplicates: true });
    }

    // Seed 45 days of synthetic attendance sessions for the primary course offering so the Heatmap lights up
    const sampleRoster = students.slice(0, Math.min(60, students.length));
    const existingSessions = await prisma.attendanceSession.count({
      where: { tenantId: tenant.id },
    });
    if (existingSessions === 0 && offerings.length > 0 && sampleRoster.length > 0) {
      const today = new Date();
      for (let daysAgo = 44; daysAgo >= 0; daysAgo--) {
        const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysAgo));
        const dayOfWeek = date.getUTCDay();
        if (dayOfWeek === 0) continue; // skip Sundays
        const session = await prisma.attendanceSession.create({
          data: {
            tenantId: tenant.id,
            courseOfferingId: offerings[0].id,
            sessionDate: date,
            slotNumber: 1,
          },
        });
        await prisma.attendanceRecord.createMany({
          data: sampleRoster.map((student) => {
            const roll = rand();
            const status = roll < 0.8 ? 'PRESENT' : roll < 0.86 ? 'LATE' : roll < 0.9 ? 'EXCUSED' : 'ABSENT';
            return {
              tenantId: tenant.id,
              sessionId: session.id,
              studentId: student.id,
              status,
            };
          }),
          skipDuplicates: true,
        });
      }
    }

    await prisma.auditEvent.create({
      data: {
        tenantId: tenant.id,
        action: 'SEED_COMPLETED',
        entityType: 'Tenant',
        entityId: tenant.id,
        metadata: { studentCount: STUDENT_COUNT, synthetic: true },
      },
    });
  }

  // Seed permanent Admin, Teacher, and Student accounts with hashed passwords (always idempotent).
  const superAdminRole = await prisma.role.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: tenant.id, code: 'SUPER_ADMIN' } },
  });
  const facultyRole = await prisma.role.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: tenant.id, code: 'FACULTY' } },
  });
  const studentRole = await prisma.role.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: tenant.id, code: 'STUDENT' } },
  });

  const primaryDept = departments[0];
  const primaryProg = programmes[0];

  const ensurePermanentMembership = async (
    userId: string,
    roleId: string,
    scopeType: string,
    scopeId: string,
  ) => {
    const membership = await prisma.userMembership.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId } },
      update: { isActive: true },
      create: { tenantId: tenant.id, userId, isActive: true },
    });
    await prisma.userRole.upsert({
      where: { membershipId_roleId: { membershipId: membership.id, roleId } },
      update: {},
      create: { membershipId: membership.id, roleId },
    });
    await prisma.scopeGrant.upsert({
      where: {
        membershipId_scopeType_scopeId: {
          membershipId: membership.id,
          scopeType,
          scopeId,
        },
      },
      update: {},
      create: {
        tenantId: tenant.id,
        membershipId: membership.id,
        scopeType,
        scopeId,
      },
    });
  };

  // 1. Permanent Admin
  const adminUser = await prisma.user.upsert({
    where: { oidcSubject: 'local:perm-admin' },
    update: {
      email: PERM_ADMIN_EMAIL,
      displayName: 'CKMOS Super Admin',
      passwordHash: hashPassword(PERM_ADMIN_PASSWORD),
      isActive: true,
    },
    create: {
      oidcSubject: 'local:perm-admin',
      email: PERM_ADMIN_EMAIL,
      displayName: 'CKMOS Super Admin',
      passwordHash: hashPassword(PERM_ADMIN_PASSWORD),
      isActive: true,
    },
  });
  await ensurePermanentMembership(adminUser.id, superAdminRole.id, 'TENANT', tenant.id);

  // 2. Permanent Teacher / Faculty
  await prisma.staffProfile.upsert({
    where: { tenantId_employeeCode: { tenantId: tenant.id, employeeCode: 'FAC-PERM-001' } },
    update: {
      fullName: 'Prof. Permanent Faculty',
      email: PERM_TEACHER_EMAIL,
      departmentId: primaryDept.id,
      designation: 'Professor',
      isActive: true,
    },
    create: {
      tenantId: tenant.id,
      employeeCode: 'FAC-PERM-001',
      fullName: 'Prof. Permanent Faculty',
      email: PERM_TEACHER_EMAIL,
      departmentId: primaryDept.id,
      designation: 'Professor',
      isActive: true,
    },
  });
  const teacherUser = await prisma.user.upsert({
    where: { oidcSubject: 'local:perm-teacher' },
    update: {
      email: PERM_TEACHER_EMAIL,
      displayName: 'Prof. Permanent Faculty',
      passwordHash: hashPassword(PERM_TEACHER_PASSWORD),
      isActive: true,
    },
    create: {
      oidcSubject: 'local:perm-teacher',
      email: PERM_TEACHER_EMAIL,
      displayName: 'Prof. Permanent Faculty',
      passwordHash: hashPassword(PERM_TEACHER_PASSWORD),
      isActive: true,
    },
  });
  await ensurePermanentMembership(teacherUser.id, facultyRole.id, 'DEPARTMENT', primaryDept.id);

  // 3. Permanent Student
  const permStudent = await prisma.student.upsert({
    where: { tenantId_registrationNumber: { tenantId: tenant.id, registrationNumber: 'CKM26-PERM-0001' } },
    update: {
      fullName: 'Permanent Demo Student',
      email: PERM_STUDENT_EMAIL,
      departmentId: primaryDept.id,
      programmeId: primaryProg.id,
      semester: 1,
      status: 'ACTIVE',
    },
    create: {
      tenantId: tenant.id,
      registrationNumber: 'CKM26-PERM-0001',
      fullName: 'Permanent Demo Student',
      email: PERM_STUDENT_EMAIL,
      departmentId: primaryDept.id,
      programmeId: primaryProg.id,
      semester: 1,
      status: 'ACTIVE',
      attendancePercent: 88.5,
    },
  });
  await prisma.studentEnrollment.upsert({
    where: {
      tenantId_studentId_programmeId: {
        tenantId: tenant.id,
        studentId: permStudent.id,
        programmeId: primaryProg.id,
      },
    },
    update: { status: 'ACTIVE' },
    create: {
      tenantId: tenant.id,
      studentId: permStudent.id,
      programmeId: primaryProg.id,
      cohortYear: 2026,
      status: 'ACTIVE',
    },
  });
  await prisma.feeInvoice.upsert({
    where: { tenantId_invoiceNo: { tenantId: tenant.id, invoiceNo: 'INV-PERM-0001' } },
    update: {},
    create: {
      tenantId: tenant.id,
      invoiceNo: 'INV-PERM-0001',
      studentId: permStudent.id,
      feeHeadId: feeHead.id,
      amountPaise: 4500000n,
      paidPaise: 4500000n,
      currency: 'INR',
      dueDate: new Date('2026-09-30'),
      status: 'PAID',
    },
  });
  const studentUser = await prisma.user.upsert({
    where: { oidcSubject: 'local:perm-student' },
    update: {
      email: PERM_STUDENT_EMAIL,
      displayName: 'Permanent Demo Student',
      passwordHash: hashPassword(PERM_STUDENT_PASSWORD),
      isActive: true,
    },
    create: {
      oidcSubject: 'local:perm-student',
      email: PERM_STUDENT_EMAIL,
      displayName: 'Permanent Demo Student',
      passwordHash: hashPassword(PERM_STUDENT_PASSWORD),
      isActive: true,
    },
  });
  await ensurePermanentMembership(studentUser.id, studentRole.id, 'STUDENT', permStudent.id);

  console.log(`Seeded permanent accounts: admin=${PERM_ADMIN_EMAIL}, teacher=${PERM_TEACHER_EMAIL}, student=${PERM_STUDENT_EMAIL} (CKM26-PERM-0001).`);
  console.log(`Seed complete for tenant "${TENANT_SLUG}" (${STUDENT_COUNT} students).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
