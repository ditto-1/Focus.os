# Week 10 : Improving Daily Streak Behaviour

**Journal date:** 6 November 2026

# Daily Streak and Consistency Tracking

## Error:
A streak indicator can become misleading if it does not accurately represent the user's activity history. Incorrect streak information may reduce user trust in the progress-tracking feature.

## Relevant Context
FOCUS.OS includes daily streak information to encourage consistency. During earlier account testing, an issue was identified where a newly registered account displayed a streak despite having no previous activity.

## Key Observation
Streaks should be calculated using actual user activity and should remain specific to the current account. An artificial default value may make the interface appear populated but does not represent genuine progress.

## Solution
The streak-related behaviour was reviewed alongside the account-specific progress handling. The importance of removing artificial progress values and ensuring that activity records belong to the correct user was considered during the review.

## Further Work
Additional testing with fresh accounts and existing accounts is required to verify streak accuracy across different login and account-switching situations.
