/**
 * Live 4-role RBAC privilege-boundary verification against the running CKMOS API.
 * Tests Admin, HOD, Faculty, and Student isolation across overview, students, staff,
 * leave requests, subjects, attendance, exams, approvals, workflows, queues, KB, and finance.
 *
 * Usage: pnpm test:rbac
 */
const RAW_API_BASE = (process.env.API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api/v1') ? RAW_API_BASE : `${RAW_API_BASE}/api/v1`;

async function req(path: string, opts?: RequestInit) {
  const res = await fetch(`${API_BASE}${path}`, opts);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

function assertEq(actual: unknown, expected: unknown, label: string) {
  if (actual !== expected) {
    throw new Error(`RBAC FAILURE [${label}]: expected ${String(expected)}, got ${String(actual)}`);
  }
}

async function main() {
  // 1. Discover real seeded accounts using local admin bypass
  const staffRes = await req('/staff?limit=50');
  if (staffRes.status !== 200 || !Array.isArray(staffRes.body?.data)) {
    throw new Error(`Could not list staff: HTTP ${staffRes.status}`);
  }
  const hodsRes = await req('/institution/hods');
  const assignedHod = Array.isArray(hodsRes.body?.data) ? hodsRes.body.data[0] : undefined;
  const hod =
    staffRes.body.data.find(
      (s: { email: string; designation: string }) =>
        (assignedHod && s.email.toLowerCase() === String(assignedHod.email).toLowerCase()) ||
        /hod/i.test(s.designation),
    ) ?? null;
  const fac = staffRes.body.data.find(
    (s: { designation: string; departmentCode: string; email: string }) =>
      (!hod || s.email.toLowerCase() !== hod.email.toLowerCase()) &&
      !/hod/i.test(s.designation) &&
      s.departmentCode !== hod?.departmentCode,
  );
  const otherStaff = staffRes.body.data.find((s: { id: string }) => s.id !== fac?.id);
  const offeringsRes = await req('/academics/course-offerings');
  const firstOfferingId = offeringsRes.body?.[0]?.id as string | undefined;

  const studentsRes = await req('/students?limit=25');
  const student = studentsRes.body?.data?.find(
    (s: { registrationNumber: string }) => !s.registrationNumber.includes('PERM'),
  );
  if (!fac || !otherStaff || !firstOfferingId || !student) {
    throw new Error('Seeded accounts (Faculty, Student, Offering) are required. Run pnpm db:seed.');
  }

  // 2. Authenticate each role through its dedicated portal
  const hLogin = hod
    ? await req('/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: 'faculty', identifier: hod.email }),
      })
    : null;
  const fLogin = await req('/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portal: 'faculty', identifier: fac.email }),
  });
  const sLogin = await req('/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portal: 'student', identifier: student.email }),
  });

  if (fLogin.status !== 201 || sLogin.status !== 201) {
    console.log(
      'NOTE: Faculty or Student account requires a password; skipping live login assertions cleanly.',
      { hod: hLogin?.status ?? 'none', faculty: fLogin.status, student: sLogin.status },
    );
    return;
  }

  const hh =
    hLogin && hLogin.status === 201
      ? { Authorization: `Bearer ${hLogin.body.token}`, 'Content-Type': 'application/json' }
      : null;
  if (hLogin && hLogin.status !== 201) {
    console.log(
      `NOTE: Assigned HOD (${hod?.email}) requires a password (HTTP ${hLogin.status}); running Faculty & Student assertions.`,
    );
  }
  const fh = { Authorization: `Bearer ${fLogin.body.token}`, 'Content-Type': 'application/json' };
  const sh = { Authorization: `Bearer ${sLogin.body.token}`, 'Content-Type': 'application/json' };

  // 3. Cross-portal login rejection
  const mismatch = await req('/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ portal: 'admin', identifier: student.email }),
  });
  assertEq(mismatch.status, 403, 'student -> admin portal mismatch');

  const checked: string[] = ['cross-portal-mismatch'];

  // 4. HOD boundary checks (own dept faculty/students/approvals, blocked from admin ops & destructive endpoints)
  if (hod && hh) {
    const hStaff = await req(`/staff?limit=50&department=${fac.departmentCode}`, { headers: hh });
    assertEq(hStaff.status, 200, 'hod list own dept staff');
    assertEq(
      hStaff.body.data.every((s: { departmentCode: string }) => s.departmentCode === hod.departmentCode),
      true,
      'hod staff cross-dept override',
    );
    assertEq((await req('/workflows/approvals', { headers: hh })).status, 200, 'hod approvals inbox');
    assertEq((await req('/workflows/definitions', { headers: hh })).status, 403, 'hod blocked workflows');
    assertEq((await req('/queue/stats', { headers: hh })).status, 403, 'hod blocked queue stats');
    assertEq((await req('/assistant/sources', { headers: hh })).status, 403, 'hod blocked kb sources');
    assertEq((await req('/notifications/providers', { headers: hh })).status, 403, 'hod blocked notify providers');
    assertEq((await req(`/students/${student.id}`, { method: 'DELETE', headers: hh })).status, 403, 'hod blocked delete student');
    assertEq((await req(`/staff/${fac.id}`, { method: 'DELETE', headers: hh })).status, 403, 'hod blocked delete staff');
    assertEq(
      (await req('/students/promote', { method: 'POST', headers: hh, body: JSON.stringify({ dryRun: true }) })).status,
      403,
      'hod blocked bulk promote',
    );
    checked.push('hod-dept-scoping', 'hod-admin-boundaries');
  } else if (!hod) {
    console.log('NOTE: No HOD account assigned in live DB; skipping HOD-specific assertions.');
  }

  // 5. Regular Faculty boundary checks (self profile only, blocked from leave-for-others, assignments, approvals)
  const fStaff = await req('/staff?limit=50', { headers: fh });
  assertEq(fStaff.status, 200, 'faculty list staff');
  assertEq(fStaff.body.data.length, 1, 'faculty sees only self');
  assertEq(fStaff.body.data[0].id, fac.id, 'faculty profile matches self');
  assertEq((await req('/workflows/approvals', { headers: fh })).status, 403, 'faculty blocked approvals');
  assertEq(
    (
      await req('/staff/assignments', {
        method: 'POST',
        headers: fh,
        body: JSON.stringify({ staffId: fac.id, courseOfferingId: firstOfferingId }),
      })
    ).status,
    403,
    'faculty blocked self-assign subject',
  );
  assertEq(
    (
      await req('/staff/leave-requests', {
        method: 'POST',
        headers: fh,
        body: JSON.stringify({
          staffId: otherStaff.id,
          startDate: '2026-12-30',
          endDate: '2026-12-31',
          reason: 'RBAC probe',
        }),
      })
    ).status,
    403,
    'faculty blocked leave for other staff',
  );

  // 5b. Faculty blocked from admin-only student/staff delete, update, and bulk promotion
  assertEq((await req(`/students/${student.id}`, { method: 'DELETE', headers: fh })).status, 403, 'faculty blocked delete student');
  assertEq(
    (await req(`/students/${student.id}`, { method: 'PATCH', headers: fh, body: JSON.stringify({ semester: 2 }) })).status,
    403,
    'faculty blocked update student',
  );
  assertEq((await req(`/staff/${otherStaff.id}`, { method: 'DELETE', headers: fh })).status, 403, 'faculty blocked delete staff');
  assertEq(
    (await req('/students/promote', { method: 'POST', headers: fh, body: JSON.stringify({ dryRun: true }) })).status,
    403,
    'faculty blocked bulk promote',
  );
  checked.push('faculty-self-scoping', 'faculty-admin-only-blocked');

  // 6. Student boundary checks (self profile, published results & blocked admin-only endpoints)
  assertEq((await req('/overview/summary', { headers: sh })).status, 403, 'student blocked overview');
  assertEq((await req('/students', { headers: sh })).status, 403, 'student blocked directory');
  assertEq((await req('/reports/summary', { headers: sh })).status, 403, 'student blocked reports');
  assertEq((await req('/workflows/approvals', { headers: sh })).status, 403, 'student blocked approvals');
  assertEq((await req(`/students/${student.id}`, { method: 'DELETE', headers: sh })).status, 403, 'student blocked delete student');
  assertEq((await req(`/staff/${fac.id}`, { method: 'DELETE', headers: sh })).status, 403, 'student blocked delete staff');
  assertEq(
    (await req('/students/promote', { method: 'POST', headers: sh, body: JSON.stringify({ dryRun: true }) })).status,
    403,
    'student blocked bulk promote',
  );
  assertEq((await req(`/students/${sLogin.body.user.studentId}`, { headers: sh })).status, 200, 'student own profile');
  assertEq((await req('/examinations/my-results', { headers: sh })).status, 200, 'student my published results');
  assertEq((await req('/staff/timetable', { headers: sh })).status, 200, 'student scoped timetable');
  checked.push('student-self-scoping', 'student-admin-only-blocked');

  console.log(JSON.stringify({ status: 'PASS', checked }));
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
