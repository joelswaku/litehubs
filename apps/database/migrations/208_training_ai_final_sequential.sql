-- 208_training_ai_final_sequential.sql
-- The final assessment written by the training AI opens only after every
-- earlier required lesson is completed (courses already imported too).

BEGIN;

UPDATE training_lessons
   SET require_sequential = true
 WHERE code LIKE 'ai\_final\_%' ESCAPE '\'
   AND require_sequential = false;

COMMIT;
