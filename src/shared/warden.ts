export interface RoomScopeMatchInput {
  hostelId: number;
  blockName: string;
  floorLabel: string;
}

export interface AssignmentScopeRule {
  hostelId: number;
  blockName: string;
  floorLabel: string;
}

/**
 * Checks whether a hostel room falls within a warden's assigned hostel/block/floor scope.
 * Empty blockName or floorLabel on the assignment means all blocks/floors in that hostel.
 */
export function roomMatchesWardenAssignments(
  room: RoomScopeMatchInput,
  assignments: AssignmentScopeRule[],
): boolean {
  if (!assignments.length) return false;
  const rBlock = room.blockName.trim().toLowerCase();
  const rFloor = room.floorLabel.trim().toLowerCase();

  return assignments.some((a) => {
    if (a.hostelId !== room.hostelId) return false;
    const aBlock = a.blockName.trim().toLowerCase();
    const aFloor = a.floorLabel.trim().toLowerCase();
    if (aBlock && aBlock !== rBlock) return false;
    if (aFloor && aFloor !== rFloor) return false;
    return true;
  });
}

export function calculateOccupancyRate(occupiedBeds: number, totalBeds: number): number {
  if (!Number.isFinite(totalBeds) || totalBeds <= 0) return 0;
  const safeOccupied = Math.max(0, occupiedBeds);
  return Math.min(100, Math.round((safeOccupied / totalBeds) * 1000) / 10);
}

export function isLeaveOverdue(
  status: string,
  returnPlanned: string,
  actualReturn: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (actualReturn) return false;
  if (status !== 'approved') return false;
  if (!returnPlanned) return false;
  const parsed = Date.parse(returnPlanned);
  if (Number.isNaN(parsed)) return false;
  return nowMs > parsed;
}

export interface AttendanceStatusCounts {
  total: number;
  present: number;
  absent: number;
  onLeave: number;
  medical: number;
  late: number;
  attendanceRate: number;
  unexplainedAbsences: number;
}

export function summarizeHostelAttendance(
  statuses: Array<{ status: string; hasApprovedLeave?: boolean }>,
): AttendanceStatusCounts {
  const counts: AttendanceStatusCounts = {
    total: statuses.length,
    present: 0,
    absent: 0,
    onLeave: 0,
    medical: 0,
    late: 0,
    attendanceRate: 0,
    unexplainedAbsences: 0,
  };

  for (const row of statuses) {
    if (row.status === 'present') counts.present += 1;
    else if (row.status === 'late') counts.late += 1;
    else if (row.status === 'on_leave') counts.onLeave += 1;
    else if (row.status === 'medical') counts.medical += 1;
    else if (row.status === 'absent') {
      counts.absent += 1;
      if (!row.hasApprovedLeave) counts.unexplainedAbsences += 1;
    }
  }

  if (counts.total > 0) {
    counts.attendanceRate = Math.round(((counts.present + counts.late) / counts.total) * 1000) / 10;
  }
  return counts;
}

export function getDateRangeForPeriod(period: 'weekly' | 'monthly', anchorIsoDate?: string): { from: string; to: string } {
  const anchor = anchorIsoDate ? new Date(`${anchorIsoDate}T00:00:00Z`) : new Date();
  const validAnchor = Number.isNaN(anchor.getTime()) ? new Date() : anchor;
  const to = validAnchor.toISOString().slice(0, 10);
  const start = new Date(validAnchor.getTime());
  start.setUTCDate(start.getUTCDate() - (period === 'monthly' ? 29 : 6));
  const from = start.toISOString().slice(0, 10);
  return { from, to };
}
