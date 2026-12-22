export type PortalKey = 'office' | 'teacher' | 'student' | 'staff' | 'warden' | 'parent';

export type BuiltInRoleKey =
  | 'super_admin'
  | 'school_admin'
  | 'principal'
  | 'vice_principal'
  | 'teacher'
  | 'student'
  | 'hostel_warden'
  | 'accountant'
  | 'librarian'
  | 'receptionist'
  | 'exam_coordinator'
  | 'attendance_coordinator'
  | 'transport_coordinator'
  | 'it_admin'
  | 'lab_assistant'
  | 'security_staff'
  | 'maintenance_staff'
  | 'parent';

export type ModuleKey =
  | 'dashboard'
  | 'students'
  | 'teachers'
  | 'staff'
  | 'academics'
  | 'timetable'
  | 'attendance'
  | 'learning'
  | 'notebooks'
  | 'exams'
  | 'fees'
  | 'library'
  | 'transport'
  | 'frontdesk'
  | 'it_support'
  | 'hostel'
  | 'hostel_attendance'
  | 'hostel_leave'
  | 'hostel_visitors'
  | 'hostel_complaints'
  | 'hostel_maintenance'
  | 'hostel_mess'
  | 'hostel_reports'
  | 'announcements'
  | 'tasks'
  | 'reports'
  | 'settings'
  | 'credentials'
  | 'profile';

export interface RoleRecord {
  id: number;
  roleKey: string;
  label: string;
  portal: PortalKey;
  description: string;
  isSystem: boolean;
  permissions: Record<string, { read: boolean; write: boolean }>;
}

export interface UserSession {
  id: number;
  fullName: string;
  email: string | null;
  identifier: string | null;
  roleKey: string;
  roleLabel: string;
  portal: PortalKey;
  permissions: Record<string, { read: boolean; write: boolean }>;
  isActive: boolean;
  photoUrl: string | null;
  linkedStudentId: number | null;
  linkedTeacherId: number | null;
  linkedStaffId: number | null;
  sessionVersion: number;
  mustChangePassword?: boolean;
}

export interface SchoolSettings {
  id: number;
  schoolName: string;
  tagline: string;
  logoUrl: string | null;
  address: string;
  phone: string;
  email: string;
  website: string;
  currency: string;
  workingDays: string[];
  schoolStartTime: string;
  schoolEndTime: string;
  periodsPerDay: number;
  periodDurationMinutes: number;
  lowAttendanceThreshold: number;
  gradingScale: GradeBand[];
  smtpConfigured: boolean;
  smsConfigured: boolean;
  activeAcademicYearId: number | null;
  credentialVaultPersistent: boolean;
}

export interface GradeBand {
  grade: string;
  minPercent: number;
  label: string;
}

export interface AcademicYear {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface SchoolClass {
  id: number;
  name: string;
  numericOrder: number;
  academicYearId: number | null;
  isArchived: boolean;
  sectionCount?: number;
  studentCount?: number;
}

export interface Section {
  id: number;
  classId: number;
  className?: string;
  name: string;
  roomLabel: string;
  capacity: number;
  classTeacherId: number | null;
  classTeacherName?: string | null;
  studentCount?: number;
  isArchived: boolean;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  subjectType: 'compulsory' | 'optional';
  classId: number | null;
  className?: string | null;
  maxMarks: number;
  passMarks: number;
  isArchived: boolean;
}

export interface TeacherAssignment {
  id: number;
  teacherId: number;
  teacherName?: string;
  employeeId?: string;
  classId: number;
  className?: string;
  sectionId: number | null;
  sectionName?: string | null;
  subjectId: number;
  subjectName?: string;
  subjectCode?: string;
  isClassTeacher: boolean;
  weeklyPeriods: number;
}

export interface StudentRecord {
  id: number;
  userId: number | null;
  admissionNo: string;
  rollNo: string;
  fullName: string;
  gender: string;
  dob: string;
  email: string;
  phone: string;
  address: string;
  bloodGroup: string;
  photoUrl: string | null;
  classId: number | null;
  className?: string | null;
  sectionId: number | null;
  sectionName?: string | null;
  academicYearId: number | null;
  academicYearName?: string | null;
  guardianName: string;
  guardianRelation: string;
  guardianPhone: string;
  guardianEmail: string;
  emergencyContact: string;
  previousSchool: string;
  admissionDate: string;
  status: 'active' | 'inactive' | 'withdrawn' | 'promoted' | 'archived';
  hasCredential?: boolean;
  createdAt: string;
}

export interface TeacherRecord {
  id: number;
  userId: number | null;
  employeeId: string;
  fullName: string;
  email: string;
  phone: string;
  photoUrl: string | null;
  qualification: string;
  specialization: string;
  experienceYears: number;
  joinDate: string;
  address: string;
  status: 'active' | 'inactive' | 'archived';
  weeklyWorkload?: number;
  assignedClasses?: string[];
  assignedSubjects?: string[];
  hasCredential?: boolean;
  createdAt: string;
}

export interface StaffRecord {
  id: number;
  userId: number | null;
  employeeId: string;
  fullName: string;
  email: string;
  phone: string;
  photoUrl: string | null;
  roleKey: string;
  roleLabel?: string;
  department: string;
  category: string;
  shift: string;
  joinDate: string;
  status: 'active' | 'inactive' | 'archived';
  hasCredential?: boolean;
  createdAt: string;
}

export interface TimetableEntry {
  id: number;
  academicYearId: number | null;
  classId: number;
  className?: string;
  sectionId: number | null;
  sectionName?: string | null;
  dayOfWeek: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  breakLabel: string;
  subjectId: number | null;
  subjectName?: string | null;
  teacherId: number | null;
  teacherName?: string | null;
  roomLabel: string;
  isPublished: boolean;
}

export interface AttendanceEntry {
  id: number;
  subjectType: 'student' | 'teacher' | 'staff';
  subjectId: number;
  subjectName?: string;
  subjectIdentifier?: string;
  classId: number | null;
  sectionId: number | null;
  attDate: string;
  periodNo: number | null;
  status: 'present' | 'absent' | 'late' | 'excused';
  remarks: string;
  markedByName: string;
  updatedAt: string;
}

export interface Notebook {
  id: number;
  ownerUserId: number;
  title: string;
  subjectId: number | null;
  subjectName?: string | null;
  coverColor: string;
  paperStyle: 'ruled' | 'plain' | 'grid' | 'dotted' | 'graph';
  pageCount: number;
  updatedAt: string;
}

export interface NotebookStrokePoint {
  x: number;
  y: number;
  p?: number;
}

export interface NotebookStroke {
  id?: number;
  tool: 'pen' | 'pencil' | 'highlighter' | 'eraser';
  color: string;
  size: number;
  points: NotebookStrokePoint[];
}

export interface NotebookElement {
  id: string;
  type: 'image' | 'table' | 'formula';
  content: string;
  caption?: string;
  rows?: string[][];
}

export interface NotebookPage {
  id: number;
  notebookId: number;
  pageNumber: number;
  title: string;
  paperStyle: 'ruled' | 'plain' | 'grid' | 'dotted' | 'graph';
  contentText: string;
  elements: NotebookElement[];
  strokes: NotebookStroke[];
  attachments: DocumentFile[];
  updatedAt: string;
}

export interface DocumentFile {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  entityType: string;
  entityId: number;
  createdAt: string;
}

export interface ClassworkItem {
  id: number;
  title: string;
  instructions: string;
  classId: number;
  className?: string;
  sectionId: number | null;
  sectionName?: string | null;
  subjectId: number | null;
  subjectName?: string | null;
  teacherName?: string;
  publishedAt: string;
  attachments: DocumentFile[];
  personalNote?: string;
}

export interface HomeworkItem {
  id: number;
  title: string;
  instructions: string;
  classId: number;
  className?: string;
  sectionId: number | null;
  sectionName?: string | null;
  subjectId: number | null;
  subjectName?: string | null;
  teacherName?: string;
  dueDate: string;
  maxMarks: number;
  createdAt: string;
  attachments: DocumentFile[];
  submissionCount?: number;
  mySubmission?: HomeworkSubmission | null;
}

export interface HomeworkSubmission {
  id: number;
  homeworkId: number;
  homeworkTitle?: string;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  answerText: string;
  status: 'submitted' | 'graded' | 'returned';
  marks: number | null;
  feedback: string;
  submittedAt: string;
  attachments: DocumentFile[];
}

export interface Examination {
  id: number;
  title: string;
  term: string;
  academicYearId: number | null;
  startDate: string;
  endDate: string;
  status: 'draft' | 'scheduled' | 'in_progress' | 'verified' | 'published';
  schedules?: ExamSchedule[];
}

export interface ExamSchedule {
  id: number;
  examId: number;
  classId: number;
  className?: string;
  subjectId: number;
  subjectName?: string;
  examDate: string;
  startTime: string;
  endTime: string;
  roomLabel: string;
  invigilatorId: number | null;
  invigilatorName?: string | null;
  maxMarks: number;
  passMarks: number;
}

export interface MarkEntry {
  id: number;
  examId: number;
  examTitle?: string;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  rollNo?: string;
  subjectId: number;
  subjectName?: string;
  marksObtained: number;
  maxMarks: number;
  passMarks: number;
  grade: string;
  status: 'draft' | 'verified' | 'published';
  remarks: string;
}

export interface FeeCategory {
  id: number;
  name: string;
  description: string;
  defaultAmount: number;
  frequency: string;
}

export interface FeeInvoice {
  id: number;
  invoiceNo: string;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  className?: string;
  categoryId: number | null;
  categoryName: string;
  title: string;
  amount: number;
  discountAmount: number;
  discountReason: string;
  paidAmount: number;
  dueDate: string;
  status: 'pending' | 'partial' | 'paid' | 'overdue';
  createdAt: string;
}

export interface FeePayment {
  id: number;
  feeId: number;
  studentId: number;
  studentName?: string;
  receiptNo: string;
  amount: number;
  paymentMethod: string;
  referenceNo: string;
  paidAt: string;
  recordedByName: string;
  notes: string;
}

export interface LibraryBook {
  id: number;
  isbn: string;
  title: string;
  author: string;
  category: string;
  shelfLocation: string;
  totalCopies: number;
  availableCopies: number;
}

export interface LibraryTransaction {
  id: number;
  bookId: number;
  bookTitle?: string;
  borrowerName: string;
  borrowerType: 'student' | 'teacher' | 'staff';
  borrowerRefId: number | null;
  issuedAt: string;
  dueDate: string;
  returnedAt: string | null;
  status: 'issued' | 'returned' | 'overdue';
}

export interface Vehicle {
  id: number;
  vehicleNumber: string;
  vehicleType: string;
  capacity: number;
  driverId: number | null;
  driverName?: string | null;
  insuranceExpiry: string;
  fitnessExpiry: string;
  status: 'active' | 'maintenance' | 'inactive';
}

export interface Driver {
  id: number;
  fullName: string;
  licenseNumber: string;
  licenseExpiry: string;
  phone: string;
  status: 'active' | 'inactive';
}

export interface TransportRoute {
  id: number;
  routeName: string;
  vehicleId: number | null;
  vehicleNumber?: string | null;
  stops: string[];
  departureTime: string;
  returnTime: string;
  monthlyFee: number;
  allocatedCount?: number;
}

export interface VisitorRecord {
  id: number;
  visitorName: string;
  phone: string;
  purpose: string;
  personToMeet: string;
  checkInAt: string;
  checkOutAt: string | null;
  badgeNo: string;
  notes: string;
}

export interface EnquiryRecord {
  id: number;
  callerName: string;
  phone: string;
  email: string;
  enquiryType: string;
  message: string;
  followUpDate: string;
  status: 'open' | 'follow_up' | 'resolved';
  createdAt: string;
}

export interface ITTicket {
  id: number;
  title: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved';
  reportedByName: string;
  assignedToName: string;
  resolution: string;
  createdAt: string;
}

export interface ITAsset {
  id: number;
  assetTag: string;
  name: string;
  category: string;
  location: string;
  assignedTo: string;
  condition: 'good' | 'fair' | 'repair' | 'retired';
  purchasedDate: string;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'teachers' | 'staff' | 'class';
  classId: number | null;
  className?: string | null;
  priority: 'normal' | 'important' | 'urgent';
  scheduledFor: string | null;
  publishedByName: string;
  createdAt: string;
}

export interface SchoolEvent {
  id: number;
  title: string;
  description: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  location: string;
  category: string;
}

export interface AdminTask {
  id: number;
  title: string;
  description: string;
  assignedToUserId: number | null;
  assignedToName?: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'completed';
  dueDate: string;
  createdByName: string;
  createdAt: string;
  commentCount?: number;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  userId: number | null;
  userName: string;
  userRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

// ---------------- WARDEN & HOSTEL MANAGEMENT TYPES ----------------

export type HostelGenderType = 'boys' | 'girls' | 'coed';
export type HostelAttSession = 'morning' | 'evening' | 'night' | 'roll_call';
export type HostelAttStatus = 'present' | 'absent' | 'on_leave' | 'medical' | 'late';
export type HostelComplaintCategory = 'food' | 'room' | 'sanitation' | 'health' | 'bullying' | 'safety' | 'other';
export type HostelComplaintStatus = 'pending' | 'under_review' | 'resolved';
export type HostelLeaveStatus = 'pending' | 'approved' | 'rejected' | 'returned';
export type HostelVisitorStatus = 'pending' | 'approved' | 'rejected' | 'checked_in' | 'checked_out';
export type HostelMaintenanceArea = 'room' | 'bathroom' | 'electrical' | 'water' | 'furniture' | 'other';
export type MessMealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';

export interface HostelRecord {
  id: number;
  name: string;
  code: string;
  genderType: HostelGenderType;
  address: string;
  capacity: number;
  status: 'active' | 'maintenance' | 'inactive';
  roomCount?: number;
  occupiedBeds?: number;
  totalBeds?: number;
  wardenCount?: number;
  createdAt: string;
}

export interface HostelRoomRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  blockName: string;
  floorLabel: string;
  roomNumber: string;
  capacity: number;
  roomType: string;
  status: 'available' | 'full' | 'maintenance';
  occupiedBeds: number;
  availableBeds: number;
  occupants?: Array<{ studentId: number; fullName: string; admissionNo: string; bedLabel: string }>;
}

export interface WardenAssignmentRecord {
  id: number;
  wardenUserId: number;
  wardenName?: string;
  wardenIdentifier?: string;
  wardenEmail?: string;
  hostelId: number;
  hostelName?: string;
  hostelGenderType?: HostelGenderType;
  blockName: string;
  floorLabel: string;
  canAssignRooms: boolean;
  canApproveLeave: boolean;
  canViewMedical: boolean;
  canViewConfidentialIncidents: boolean;
  createdAt: string;
}

export interface WardenScopePermissions {
  isAdmin: boolean;
  canAssignRooms: boolean;
  canApproveLeave: boolean;
  canViewMedical: boolean;
  canViewConfidentialIncidents: boolean;
  assignments: WardenAssignmentRecord[];
}

export interface StudentMedicalInfo {
  studentId: number;
  bloodGroup: string;
  allergies: string;
  medicalConditions: string;
  medications: string;
  doctorName: string;
  doctorPhone: string;
  emergencyInstructions: string;
  updatedAt?: string;
}

export interface HostelStudentRecord {
  id: number;
  userId: number | null;
  admissionNo: string;
  fullName: string;
  gender: string;
  photoUrl: string | null;
  classId: number | null;
  className: string;
  sectionName: string;
  guardianName: string;
  guardianPhone: string;
  emergencyContact: string;
  hostelId: number | null;
  hostelName: string;
  roomId: number | null;
  blockName: string;
  floorLabel: string;
  roomNumber: string;
  bedLabel: string;
  todayAttendanceStatus: HostelAttStatus | null;
  onApprovedLeave: boolean;
  medicalInfo?: StudentMedicalInfo | null;
}

export interface HostelAttendanceRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  roomId: number | null;
  roomNumber?: string;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  className?: string;
  attDate: string;
  session: HostelAttSession;
  status: HostelAttStatus;
  remarks: string;
  markedByName: string;
  createdAt: string;
}

export interface HostelLeaveRequest {
  id: number;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  className?: string;
  guardianPhone?: string;
  hostelId: number;
  hostelName?: string;
  roomNumber?: string;
  leaveType: 'leave' | 'outpass';
  reason: string;
  destination: string;
  departurePlanned: string;
  returnPlanned: string;
  actualDeparture: string | null;
  actualReturn: string | null;
  status: HostelLeaveStatus;
  reviewedByName: string;
  reviewNotes: string;
  parentNotifiedAt: string | null;
  overdueAlertSent: boolean;
  isOverdue?: boolean;
  createdAt: string;
}

export interface HostelVisitorRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  studentId: number;
  studentName?: string;
  admissionNo?: string;
  roomNumber?: string;
  visitorName: string;
  phone: string;
  relation: string;
  purpose: string;
  badgeNo: string;
  status: HostelVisitorStatus;
  approvedByName: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  notes: string;
  createdAt: string;
}

export interface HostelComplaintRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  roomId: number | null;
  roomNumber?: string;
  studentId: number | null;
  studentName?: string;
  category: HostelComplaintCategory;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: HostelComplaintStatus;
  resolution: string;
  escalatedToAdmin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HostelIncidentRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  roomId: number | null;
  roomNumber?: string;
  studentId: number | null;
  studentName?: string;
  title: string;
  description: string;
  incidentDate: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  isConfidential: boolean;
  escalatedToPrincipal: boolean;
  actionTaken: string;
  reportedByName: string;
  attachments: DocumentFile[];
  createdAt: string;
}

export interface HostelMaintenanceRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  roomId: number | null;
  roomNumber?: string;
  area: HostelMaintenanceArea;
  title: string;
  description: string;
  isPropertyDamage: boolean;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'completed';
  reportedByName: string;
  resolutionNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HostelInspectionRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  roomId: number | null;
  roomNumber?: string;
  inspectionType: 'cleanliness' | 'sanitation';
  inspectionDate: string;
  rating: 'excellent' | 'good' | 'fair' | 'poor';
  score: number;
  notes: string;
  inspectedByName: string;
  createdAt: string;
}

export interface MessMenuRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  menuDate: string;
  mealType: MessMealType;
  itemsText: string;
  notes: string;
}

export interface MessFeedbackRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  menuDate: string;
  mealType: MessMealType;
  entryType: 'feedback' | 'shortage' | 'kitchen_issue';
  rating: number | null;
  description: string;
  status: 'open' | 'noted' | 'resolved';
  reportedByName: string;
  createdAt: string;
}

export interface WardenDailyReportRecord {
  id: number;
  hostelId: number;
  hostelName?: string;
  reportDate: string;
  morningSummary: string;
  eveningSummary: string;
  nightRollCallSummary: string;
  studentsOnLeaveCount: number;
  absentCount: number;
  incidentsSummary: string;
  healthConcerns: string;
  cleanlinessStatus: string;
  maintenanceIssues: string;
  observations: string;
  status: 'draft' | 'submitted' | 'reviewed';
  submittedByName: string;
  reviewedByName: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface HostelMessageRecord {
  id: number;
  hostelId: number | null;
  hostelName?: string;
  recipientType: 'student_group' | 'parent' | 'admin' | 'principal' | 'warden';
  studentId: number | null;
  studentName?: string;
  recipientUserId: number | null;
  channel: 'in_app' | 'email_queued' | 'sms_queued';
  subject: string;
  body: string;
  isEmergency: boolean;
  senderName: string;
  senderRole: string;
  createdAt: string;
}
