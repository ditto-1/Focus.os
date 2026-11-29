# Week 7 : Improving Task Recommendation Accuracy

**Journal date:** 16 October 2026

# Task Recommendation Refinement

## Error:
A recommendation system may suggest a task that is important but not necessarily suitable for the user's current situation. If available time, task priority and estimated duration are not considered properly, the recommendation may become less practical.

## Relevant Context
FOCUS.OS includes the "What Should I Do Now?" feature, which considers task priority, deadlines, estimated duration and available time to suggest the next activity.

## Key Observation
Task recommendations should balance urgency and practicality. A task approaching its deadline may deserve greater attention, but its estimated duration should also be considered when deciding whether it can be completed within the available time.

## Solution
The task recommendation workflow was reviewed to ensure that different task attributes contribute to a useful suggestion. Attention was given to the relationship between task urgency, estimated duration and available time. The recommendation explanation was also considered important because users should understand why a particular task has been suggested.
