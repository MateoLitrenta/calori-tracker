import type { CoachGoal, CoachGoalProposal } from '../utils/coachGoals.ts';

/** The same identity, values, period and revision must be acknowledged by both
 * boundaries. A replayed creation can be an already closed goal. */
export function matchesGoalReceipt(goal: CoachGoal, proposal: CoachGoalProposal): boolean {
  if (goal.id !== proposal.id || goal.activity !== proposal.activity || goal.type !== proposal.type ||
    goal.target !== proposal.target || goal.stepThreshold !== proposal.stepThreshold ||
    goal.startDate !== proposal.startDate || goal.endDate !== proposal.endDate) return false;
  if (proposal.operation === 'accept') return goal.status === 'active' || goal.status === 'closed';
  return proposal.expectedVersion !== undefined && goal.version === proposal.expectedVersion + 1 &&
    goal.status === (proposal.operation === 'cancel' ? 'cancelled' : 'active');
}
