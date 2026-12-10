import {
  LearningRoadmapData,
  LearningRoadmapProgressPayload,
} from '../types';

export interface MilestoneProgressItem {
  milestoneId: string;
  title: string;
  phaseLabel: string;
  startDay: number;
  endDay: number;
  completedCount: number;
  totalCount: number;
  percentage: number;
  isCompleted: boolean;
}

export interface SkillActivitySummary {
  skillName: string;
  completedTasks: number;
  totalTasks: number;
  percentage: number;
}

export interface ComputedRoadmapProgress {
  completedTaskIds: string[];
  completedTaskSet: Set<string>;
  completedMilestoneIds: string[];
  completedMilestoneSet: Set<string>;
  completedCapstoneItemIds: string[];
  completedCapstoneSet: Set<string>;
  completedTasksCount: number;
  remainingTasksCount: number;
  totalTasksCount: number;
  completedCapstoneCount: number;
  totalCapstoneCount: number;
  overallProgressPercentage: number;
  currentLearningDay: number;
  milestoneProgress: MilestoneProgressItem[];
  skillActivities: SkillActivitySummary[];
  completedSkillsCount: number;
}

export function computeRoadmapProgress(
  roadmap: LearningRoadmapData,
  progress: Pick<
    LearningRoadmapProgressPayload,
    'completedTaskIds' | 'completedCapstoneItemIds'
  > | null,
): ComputedRoadmapProgress {
  const validDayTaskIds = new Set(roadmap.days.map((d) => d.taskId));
  const validCapstoneIds = new Set(
    roadmap.capstone.deliverables.map((item) => item.itemId),
  );

  const completedTaskSet = new Set(
    (progress?.completedTaskIds ?? []).filter((id) => validDayTaskIds.has(id)),
  );
  const completedCapstoneSet = new Set(
    (progress?.completedCapstoneItemIds ?? []).filter((id) =>
      validCapstoneIds.has(id),
    ),
  );

  const completedMilestoneIds: string[] = [];
  const completedMilestoneSet = new Set<string>();

  const milestoneProgress: MilestoneProgressItem[] = roadmap.milestones.map(
    (milestone) => {
      const daysInMilestone = roadmap.days.filter(
        (day) => day.milestoneId === milestone.milestoneId,
      );
      const totalCount = daysInMilestone.length;
      const completedCount = daysInMilestone.filter((day) =>
        completedTaskSet.has(day.taskId),
      ).length;
      const isCompleted = totalCount > 0 && completedCount === totalCount;
      if (isCompleted) {
        completedMilestoneIds.push(milestone.milestoneId);
        completedMilestoneSet.add(milestone.milestoneId);
      }

      const percentage =
        totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

      return {
        milestoneId: milestone.milestoneId,
        title: milestone.title,
        phaseLabel: milestone.phaseLabel,
        startDay: milestone.startDay,
        endDay: milestone.endDay,
        completedCount,
        totalCount,
        percentage,
        isCompleted,
      };
    },
  );

  const totalTasksCount = roadmap.days.length;
  const completedTasksCount = completedTaskSet.size;
  const remainingTasksCount = Math.max(0, totalTasksCount - completedTasksCount);

  const totalCapstoneCount = roadmap.capstone.deliverables.length;
  const completedCapstoneCount = completedCapstoneSet.size;

  const totalTrackableItems = totalTasksCount + totalCapstoneCount;
  const totalCompletedItems = completedTasksCount + completedCapstoneCount;

  const overallProgressPercentage =
    totalTrackableItems > 0
      ? Math.round((totalCompletedItems / totalTrackableItems) * 100)
      : 0;

  // Lowest-numbered day whose task has not been checked off yet, or the final day when finished.
  const sortedDays = [...roadmap.days].sort((a, b) => a.dayNumber - b.dayNumber);
  const nextIncompleteDay = sortedDays.find(
    (day) => !completedTaskSet.has(day.taskId),
  );
  const currentLearningDay = nextIncompleteDay
    ? nextIncompleteDay.dayNumber
    : roadmap.totalDays;

  // Group learning activity progress by target skill.
  const skillMap = new Map<
    string,
    { display: string; completed: number; total: number }
  >();
  for (const day of roadmap.days) {
    const key = day.targetSkill.trim().toLowerCase();
    const existing = skillMap.get(key) ?? {
      display: day.targetSkill,
      completed: 0,
      total: 0,
    };
    existing.total += 1;
    if (completedTaskSet.has(day.taskId)) {
      existing.completed += 1;
    }
    skillMap.set(key, existing);
  }

  const skillActivities: SkillActivitySummary[] = Array.from(
    skillMap.values(),
  ).map((item) => ({
    skillName: item.display,
    completedTasks: item.completed,
    totalTasks: item.total,
    percentage:
      item.total > 0 ? Math.round((item.completed / item.total) * 100) : 0,
  }));

  const completedSkillsCount = skillActivities.filter(
    (item) => item.completedTasks > 0,
  ).length;

  return {
    completedTaskIds: Array.from(completedTaskSet),
    completedTaskSet,
    completedMilestoneIds,
    completedMilestoneSet,
    completedCapstoneItemIds: Array.from(completedCapstoneSet),
    completedCapstoneSet,
    completedTasksCount,
    remainingTasksCount,
    totalTasksCount,
    completedCapstoneCount,
    totalCapstoneCount,
    overallProgressPercentage,
    currentLearningDay,
    milestoneProgress,
    skillActivities,
    completedSkillsCount,
  };
}
