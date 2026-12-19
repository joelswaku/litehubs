-- 207_training_ai_full_course.sql
-- The training AI assistant can now write a complete course from a topic
-- ("full_course"): allow it in the AI request log.

BEGIN;

ALTER TABLE training_ai_requests DROP CONSTRAINT IF EXISTS training_ai_requests_action_check;
ALTER TABLE training_ai_requests ADD CONSTRAINT training_ai_requests_action_check CHECK (action IN (
  'course_outline', 'full_course', 'objectives', 'policy_to_lessons', 'quiz_questions',
  'simplify', 'translate', 'quiz_source_check'
));

COMMIT;
