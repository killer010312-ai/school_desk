import {
  type AnyRecord,
  createDocWithId,
  getDocData,
  listDocs,
  patchDoc,
  recordAudit,
  removeDoc,
  syncPublicStats,
} from '../firebaseDb.ts';
import { HttpError, type RouteContext, matchPattern, num, requireUser, str } from './routerTypes.ts';

export async function handleOperationsRoutes(ctx: RouteContext): Promise<{ matched: true; data: unknown } | { matched: false }> {
  const { method, path, body } = ctx;

  // Fees & Payments
  if (method === 'GET' && path === '/fees/categories') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('fee_categories', [], 100) };
  }
  if (method === 'POST' && path === '/fees/categories') {
    requireUser(ctx);
    const created = await createDocWithId('fee_categories', {
      name: str(body['name'], 100),
      description: str(body['description'], 300),
      defaultAmount: num(body['defaultAmount']),
      frequency: str(body['frequency'] || 'Term', 40),
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'GET' && path === '/fees') {
    requireUser(ctx);
    const [fees, students, classes] = await Promise.all([
      listDocs<AnyRecord>('fees', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
      listDocs<AnyRecord>('classes', [], 200).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), s]));
    const cMap = new Map(classes.map((c) => [num(c['id']), String(c['name'])]));
    return {
      matched: true,
      data: fees.map((f) => {
        const st = stMap.get(num(f['studentId']));
        return {
          ...f,
          studentName: st?.['fullName'] ?? '',
          admissionNo: st?.['admissionNo'] ?? '',
          className: st?.['classId'] ? cMap.get(num(st['classId'])) ?? '' : '',
        };
      }),
    };
  }
  if (method === 'POST' && path === '/fees') {
    const user = requireUser(ctx);
    const invoiceNo = `INV-${Date.now().toString().slice(-6)}`;
    const created = await createDocWithId('fees', {
      invoiceNo,
      studentId: num(body['studentId']),
      categoryId: body['categoryId'] ? num(body['categoryId']) : null,
      categoryName: str(body['categoryName'] || 'Tuition', 100),
      title: str(body['title'] || 'School Fee', 160),
      amount: num(body['amount']),
      discountAmount: num(body['discountAmount']),
      discountReason: str(body['discountReason'], 200),
      paidAmount: 0,
      dueDate: str(body['dueDate'], 20),
      status: 'pending',
    });
    await recordAudit(user, 'FEE_CREATED', 'fees', created.id, invoiceNo, ctx.authUid);
    return { matched: true, data: { id: created.id, invoiceNo } };
  }
  const feePay = matchPattern('/fees/:id/payments', path);
  if (feePay && method === 'POST') {
    const user = requireUser(ctx);
    const feeId = num(feePay['id']);
    const fee = await getDocData<AnyRecord>('fees', feeId);
    if (!fee) throw new HttpError('Invoice not found.', 404);
    const amount = num(body['amount']);
    if (amount <= 0) throw new HttpError('Payment amount must be greater than zero.', 400);
    const receiptNo = `RCP-${Date.now().toString().slice(-6)}`;
    const created = await createDocWithId('payments', {
      feeId,
      studentId: num(fee['studentId']),
      receiptNo,
      amount,
      paymentMethod: str(body['paymentMethod'] || 'Cash', 40),
      referenceNo: str(body['referenceNo'], 80),
      notes: str(body['notes'], 300),
      recordedByUserId: user.id,
      recordedByName: user.fullName,
      paidAt: new Date().toISOString(),
    });
    const newPaid = num(fee['paidAmount']) + amount;
    const netDue = Math.max(0, num(fee['amount']) - num(fee['discountAmount']));
    await patchDoc('fees', feeId, {
      paidAmount: newPaid,
      status: newPaid >= netDue ? 'paid' : 'partial',
    });
    return { matched: true, data: { id: created.id, receiptNo } };
  }
  const feeDel = matchPattern('/fees/:id', path);
  if (feeDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('fees', feeDel['id']);
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/payments') {
    requireUser(ctx);
    const [pays, students] = await Promise.all([
      listDocs<AnyRecord>('payments', [], 500),
      listDocs<AnyRecord>('students', [], 500).catch(() => []),
    ]);
    const stMap = new Map(students.map((s) => [num(s['id']), String(s['fullName'])]));
    return { matched: true, data: pays.map((p) => ({ ...p, studentName: stMap.get(num(p['studentId'])) ?? '' })) };
  }

  // Library
  if (method === 'GET' && path === '/library/books') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('library_books', [], 300) };
  }
  if (method === 'POST' && path === '/library/books') {
    requireUser(ctx);
    const totalCopies = Math.max(1, num(body['totalCopies'], 1));
    const created = await createDocWithId('library_books', {
      isbn: str(body['isbn'], 40),
      title: str(body['title'], 180),
      author: str(body['author'], 140),
      category: str(body['category'] || 'General', 80),
      shelfLocation: str(body['shelfLocation'], 60),
      totalCopies,
      availableCopies: totalCopies,
    });
    return { matched: true, data: { id: created.id } };
  }
  const bookDel = matchPattern('/library/books/:id', path);
  if (bookDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('library_books', bookDel['id']);
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/library/transactions') {
    requireUser(ctx);
    const [txs, books] = await Promise.all([
      listDocs<AnyRecord>('library_transactions', [], 300),
      listDocs<AnyRecord>('library_books', [], 300).catch(() => []),
    ]);
    const bMap = new Map(books.map((b) => [num(b['id']), String(b['title'])]));
    return { matched: true, data: txs.map((t) => ({ ...t, bookTitle: bMap.get(num(t['bookId'])) ?? '' })) };
  }
  if (method === 'POST' && path === '/library/issue') {
    requireUser(ctx);
    const bookId = num(body['bookId']);
    const book = await getDocData<AnyRecord>('library_books', bookId);
    if (!book || num(book['availableCopies']) < 1) throw new HttpError('No copies available.', 400);
    const created = await createDocWithId('library_transactions', {
      bookId,
      borrowerName: str(body['borrowerName'], 160),
      borrowerType: str(body['borrowerType'] || 'student', 20),
      borrowerRefId: body['borrowerRefId'] ? num(body['borrowerRefId']) : null,
      issuedAt: new Date().toISOString().slice(0, 10),
      dueDate: str(body['dueDate'], 20),
      returnedAt: null,
      status: 'issued',
    });
    await patchDoc('library_books', bookId, { availableCopies: Math.max(0, num(book['availableCopies']) - 1) });
    return { matched: true, data: { id: created.id } };
  }
  const libRet = matchPattern('/library/transactions/:id/return', path);
  if (libRet && method === 'POST') {
    requireUser(ctx);
    const tx = await getDocData<AnyRecord>('library_transactions', libRet['id']);
    if (!tx) throw new HttpError('Transaction not found.', 404);
    await patchDoc('library_transactions', libRet['id'], { status: 'returned', returnedAt: new Date().toISOString().slice(0, 10) });
    const book = await getDocData<AnyRecord>('library_books', num(tx['bookId']));
    if (book) {
      await patchDoc('library_books', num(book['id']), { availableCopies: num(book['availableCopies']) + 1 });
    }
    return { matched: true, data: { ok: true } };
  }

  // Transport
  if (method === 'GET' && path === '/transport/drivers') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('drivers', [], 100) };
  }
  if (method === 'POST' && path === '/transport/drivers') {
    requireUser(ctx);
    const created = await createDocWithId('drivers', {
      fullName: str(body['fullName'], 160),
      licenseNumber: str(body['licenseNumber'], 60),
      licenseExpiry: str(body['licenseExpiry'], 20),
      phone: str(body['phone'], 40),
      status: 'active',
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'GET' && path === '/transport/vehicles') {
    requireUser(ctx);
    const [vs, ds] = await Promise.all([
      listDocs<AnyRecord>('vehicles', [], 100),
      listDocs<AnyRecord>('drivers', [], 100).catch(() => []),
    ]);
    const dMap = new Map(ds.map((d) => [num(d['id']), String(d['fullName'])]));
    return { matched: true, data: vs.map((v) => ({ ...v, driverName: v['driverId'] ? dMap.get(num(v['driverId'])) ?? null : null })) };
  }
  if (method === 'POST' && path === '/transport/vehicles') {
    requireUser(ctx);
    const created = await createDocWithId('vehicles', {
      vehicleNumber: str(body['vehicleNumber'], 40),
      vehicleType: str(body['vehicleType'] || 'Bus', 40),
      capacity: num(body['capacity'], 30),
      driverId: body['driverId'] ? num(body['driverId']) : null,
      insuranceExpiry: str(body['insuranceExpiry'], 20),
      fitnessExpiry: str(body['fitnessExpiry'], 20),
      status: 'active',
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'GET' && path === '/transport/routes') {
    requireUser(ctx);
    const [rs, vs, allocs] = await Promise.all([
      listDocs<AnyRecord>('transport_routes', [], 100),
      listDocs<AnyRecord>('vehicles', [], 100).catch(() => []),
      listDocs<AnyRecord>('transport_allocations', [], 300).catch(() => []),
    ]);
    const vMap = new Map(vs.map((v) => [num(v['id']), String(v['vehicleNumber'])]));
    return {
      matched: true,
      data: rs.map((r) => ({
        ...r,
        stops: Array.isArray(r['stops']) ? r['stops'] : [],
        vehicleNumber: r['vehicleId'] ? vMap.get(num(r['vehicleId'])) ?? null : null,
        allocatedCount: allocs.filter((a) => num(a['routeId']) === num(r['id'])).length,
      })),
    };
  }
  if (method === 'POST' && path === '/transport/routes') {
    requireUser(ctx);
    const stops = Array.isArray(body['stops'])
      ? body['stops'].slice(0, 30)
      : str(body['stops'], 500).split(',').map((s) => s.trim()).filter(Boolean);
    const created = await createDocWithId('transport_routes', {
      routeName: str(body['routeName'], 120),
      vehicleId: body['vehicleId'] ? num(body['vehicleId']) : null,
      stops,
      departureTime: str(body['departureTime'] || '07:00', 10),
      returnTime: str(body['returnTime'] || '15:30', 10),
      monthlyFee: num(body['monthlyFee']),
    });
    return { matched: true, data: { id: created.id } };
  }
  if (method === 'POST' && path === '/transport/allocations') {
    requireUser(ctx);
    const created = await createDocWithId('transport_allocations', {
      routeId: num(body['routeId']),
      studentId: num(body['studentId']),
      pickupStop: str(body['pickupStop'], 120),
    });
    return { matched: true, data: { id: created.id } };
  }
  const rtDel = matchPattern('/transport/routes/:id', path);
  if (rtDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('transport_routes', rtDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Front Desk
  if (method === 'GET' && path === '/frontdesk/visitors') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('visitors', [], 200) };
  }
  if (method === 'POST' && path === '/frontdesk/visitors') {
    requireUser(ctx);
    const created = await createDocWithId('visitors', {
      visitorName: str(body['visitorName'], 120),
      phone: str(body['phone'], 40),
      purpose: str(body['purpose'], 200),
      personToMeet: str(body['personToMeet'], 120),
      badgeNo: str(body['badgeNo'], 40),
      notes: str(body['notes'], 500),
      checkInAt: new Date().toISOString(),
      checkOutAt: null,
    });
    return { matched: true, data: { id: created.id } };
  }
  const visOut = matchPattern('/frontdesk/visitors/:id/checkout', path);
  if (visOut && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('visitors', visOut['id'], { checkOutAt: new Date().toISOString() });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/frontdesk/enquiries') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('enquiries', [], 200);
    rows.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/frontdesk/enquiries') {
    requireUser(ctx);
    const created = await createDocWithId('enquiries', {
      callerName: str(body['callerName'], 120),
      phone: str(body['phone'], 40),
      email: str(body['email'], 160),
      enquiryType: str(body['enquiryType'] || 'Admission', 60),
      message: str(body['message'], 2000),
      followUpDate: str(body['followUpDate'], 40),
      status: 'open',
    });
    return { matched: true, data: { id: created.id } };
  }
  const enqStatus = matchPattern('/frontdesk/enquiries/:id/status', path);
  if (enqStatus && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('enquiries', enqStatus['id'], { status: str(body['status'] || 'resolved', 20) });
    return { matched: true, data: { ok: true } };
  }

  // IT Support
  if (method === 'GET' && path === '/it/tickets') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('it_tickets', [], 200) };
  }
  if (method === 'POST' && path === '/it/tickets') {
    const user = requireUser(ctx);
    const created = await createDocWithId('it_tickets', {
      title: str(body['title'], 160),
      category: str(body['category'] || 'Account Support', 80),
      priority: str(body['priority'] || 'medium', 20),
      status: 'open',
      reportedByName: user.fullName,
      assignedToName: str(body['assignedToName'], 120),
      resolution: '',
    });
    return { matched: true, data: { id: created.id } };
  }
  const itTick = matchPattern('/it/tickets/:id', path);
  if (itTick && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('it_tickets', itTick['id'], {
      status: str(body['status'] || 'in_progress', 20),
      resolution: str(body['resolution'], 1000),
      assignedToName: str(body['assignedToName'], 120),
    });
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/it/assets') {
    requireUser(ctx);
    return { matched: true, data: await listDocs<AnyRecord>('it_assets', [], 200) };
  }
  if (method === 'POST' && path === '/it/assets') {
    requireUser(ctx);
    const created = await createDocWithId('it_assets', {
      assetTag: str(body['assetTag'], 60),
      name: str(body['name'], 140),
      category: str(body['category'] || 'Computer', 60),
      location: str(body['location'], 120),
      assignedTo: str(body['assignedTo'], 120),
      condition: str(body['condition'] || 'good', 20),
      purchasedDate: str(body['purchasedDate'], 20),
    });
    return { matched: true, data: { id: created.id } };
  }

  // Announcements & Events
  if (method === 'GET' && path === '/announcements') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('announcements', [], 200);
    rows.sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/announcements') {
    const user = requireUser(ctx);
    const created = await createDocWithId('announcements', {
      title: str(body['title'], 160),
      body: str(body['body'], 3000),
      audience: str(body['audience'] || 'all', 20),
      classId: body['classId'] ? num(body['classId']) : null,
      priority: str(body['priority'] || 'normal', 20),
      scheduledFor: body['scheduledFor'] ? str(body['scheduledFor'], 40) : null,
      publishedByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }
  const annDel = matchPattern('/announcements/:id', path);
  if (annDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('announcements', annDel['id']);
    return { matched: true, data: { ok: true } };
  }
  if (method === 'GET' && path === '/events') {
    requireUser(ctx);
    const rows = await listDocs<AnyRecord>('school_events', [], 200);
    rows.sort((a, b) => String(a['eventDate']).localeCompare(String(b['eventDate'])));
    return { matched: true, data: rows };
  }
  if (method === 'POST' && path === '/events') {
    requireUser(ctx);
    const created = await createDocWithId('school_events', {
      title: str(body['title'], 160),
      description: str(body['description'], 1500),
      eventDate: str(body['eventDate'], 20),
      startTime: str(body['startTime'] || '09:00', 10),
      endTime: str(body['endTime'] || '11:00', 10),
      location: str(body['location'], 120),
      category: str(body['category'] || 'Academic', 60),
      isPublic: body['isPublic'] !== false,
    });
    await syncPublicStats();
    return { matched: true, data: { id: created.id } };
  }
  const evDel = matchPattern('/events/:id', path);
  if (evDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('school_events', evDel['id']);
    await syncPublicStats();
    return { matched: true, data: { ok: true } };
  }

  // Tasks
  if (method === 'GET' && path === '/tasks') {
    requireUser(ctx);
    const [tasks, comments, users] = await Promise.all([
      listDocs<AnyRecord>('administrative_tasks', [], 200),
      listDocs<AnyRecord>('task_comments', [], 400).catch(() => []),
      listDocs<AnyRecord>('users', [], 200).catch(() => []),
    ]);
    const uMap = new Map(users.map((u) => [num(u['id']), String(u['fullName'])]));
    return {
      matched: true,
      data: tasks.map((t) => ({
        ...t,
        assignedToName: t['assignedToUserId'] ? uMap.get(num(t['assignedToUserId'])) ?? null : null,
        commentCount: comments.filter((c) => num(c['taskId']) === num(t['id'])).length,
      })),
    };
  }
  if (method === 'POST' && path === '/tasks') {
    const user = requireUser(ctx);
    const created = await createDocWithId('administrative_tasks', {
      title: str(body['title'], 160),
      description: str(body['description'], 1500),
      assignedToUserId: body['assignedToUserId'] ? num(body['assignedToUserId']) : null,
      priority: str(body['priority'] || 'medium', 20),
      status: 'todo',
      dueDate: str(body['dueDate'], 20),
      createdByName: user.fullName,
    });
    return { matched: true, data: { id: created.id } };
  }
  const taskStatus = matchPattern('/tasks/:id/status', path);
  if (taskStatus && method === 'PATCH') {
    requireUser(ctx);
    await patchDoc('administrative_tasks', taskStatus['id'], { status: str(body['status'] || 'in_progress', 20) });
    return { matched: true, data: { ok: true } };
  }
  const taskComments = matchPattern('/tasks/:id/comments', path);
  if (taskComments && method === 'GET') {
    requireUser(ctx);
    const all = await listDocs<AnyRecord>('task_comments', [], 300);
    return { matched: true, data: all.filter((c) => num(c['taskId']) === num(taskComments['id'])) };
  }
  if (taskComments && method === 'POST') {
    const user = requireUser(ctx);
    const created = await createDocWithId('task_comments', {
      taskId: num(taskComments['id']),
      authorName: user.fullName,
      commentText: str(body['commentText'], 1500),
    });
    return { matched: true, data: { id: created.id } };
  }
  const taskDel = matchPattern('/tasks/:id', path);
  if (taskDel && method === 'DELETE') {
    requireUser(ctx);
    await removeDoc('administrative_tasks', taskDel['id']);
    return { matched: true, data: { ok: true } };
  }

  // Uploads metadata (keep binaries <= safe Firestore bounds; metadata only)
  if (method === 'POST' && path === '/uploads') {
    const user = requireUser(ctx);
    const created = await createDocWithId('documents', {
      originalName: str(body['originalName'] || 'file', 160),
      mimeType: str(body['mimeType'] || 'application/octet-stream', 100),
      sizeBytes: String(body['base64Data'] ?? '').length,
      entityType: str(body['entityType'], 60),
      entityId: num(body['entityId']),
      uploadedByUserId: user.id,
    });
    return {
      matched: true,
      data: {
        id: created.id,
        originalName: str(body['originalName'] || 'file', 160),
        mimeType: str(body['mimeType'] || 'application/octet-stream', 100),
        sizeBytes: String(body['base64Data'] ?? '').length,
      },
    };
  }

  // Reports
  const repMatch = matchPattern('/reports/:type', path);
  if (repMatch && method === 'GET') {
    requireUser(ctx);
    const type = repMatch['type'];
    const generatedAt = new Date().toISOString();
    if (type === 'students') {
      const rows = (await listDocs<AnyRecord>('students', [], 500)).filter((s) => !s['deletedAt']);
      return {
        matched: true,
        data: {
          columns: ['Admission No', 'Full Name', 'Gender', 'Status', 'Guardian', 'Phone'],
          rows: rows.map((s) => [String(s['admissionNo']), String(s['fullName']), String(s['gender']), String(s['status']), String(s['guardianName']), String(s['guardianPhone'])]),
          generatedAt,
        },
      };
    }
    if (type === 'fees') {
      const rows = await listDocs<AnyRecord>('fees', [], 500);
      return {
        matched: true,
        data: {
          columns: ['Invoice No', 'Title', 'Category', 'Amount', 'Paid', 'Status', 'Due Date'],
          rows: rows.map((f) => [String(f['invoiceNo']), String(f['title']), String(f['categoryName']), num(f['amount']), num(f['paidAmount']), String(f['status']), String(f['dueDate'])]),
          generatedAt,
        },
      };
    }
    if (type === 'teachers') {
      const rows = (await listDocs<AnyRecord>('teachers', [], 300)).filter((t) => !t['deletedAt']);
      return {
        matched: true,
        data: {
          columns: ['Employee ID', 'Full Name', 'Email', 'Phone', 'Specialization', 'Status'],
          rows: rows.map((t) => [String(t['employeeId']), String(t['fullName']), String(t['email']), String(t['phone']), String(t['specialization']), String(t['status'])]),
          generatedAt,
        },
      };
    }
    if (type === 'attendance') {
      const rows = await listDocs<AnyRecord>('attendance', [], 500);
      return {
        matched: true,
        data: {
          columns: ['Date', 'Type', 'Name', 'Status', 'Marked By'],
          rows: rows.map((a) => [String(a['attDate']), String(a['subjectType']), String(a['subjectName'] ?? a['subjectId']), String(a['status']), String(a['markedByName'])]),
          generatedAt,
        },
      };
    }
    return {
      matched: true,
      data: { columns: ['Summary'], rows: [['Report ready — add records to populate data.']], generatedAt },
    };
  }

  return { matched: false };
}
