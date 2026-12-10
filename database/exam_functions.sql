
-- =====================================================
-- DEDU SECONDARY SCHOOL
-- SECURE EXAM ANSWER SAVING AND SUBMISSION
-- =====================================================


-- =====================================================
-- 1. SAVE OR UPDATE ONE ANSWER
-- =====================================================

CREATE OR REPLACE FUNCTION public.save_exam_answer(
    p_attempt_id BIGINT,
    p_question_id BIGINT,
    p_option_id BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$

DECLARE
    v_attempt RECORD;

BEGIN

    -- Require authentication.
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please log in first.';
    END IF;

    -- Lock the student's attempt.
    SELECT
        a.id,
        a.exam_id,
        a.student_id,
        a.status,
        a.started_at,
        e.duration_minutes,
        e.ends_at,
        e.status AS exam_status

    INTO v_attempt

    FROM public.exam_attempts a

    JOIN public.exams e
        ON e.id = a.exam_id

    WHERE a.id = p_attempt_id
      AND a.student_id = auth.uid()

    FOR UPDATE OF a;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Exam attempt not found.';
    END IF;

    IF v_attempt.status <> 'in_progress' THEN
        RAISE EXCEPTION 'This examination is already submitted.';
    END IF;

    IF v_attempt.exam_status <> 'published' THEN
        RAISE EXCEPTION 'This examination is not available.';
    END IF;

    -- Enforce the exam duration using database time.
    IF clock_timestamp() >
       v_attempt.started_at
       + make_interval(mins => v_attempt.duration_minutes)
    THEN
        RAISE EXCEPTION 'Examination time has expired.';
    END IF;

    -- Enforce the scheduled closing time.
    IF v_attempt.ends_at IS NOT NULL
       AND clock_timestamp() > v_attempt.ends_at
    THEN
        RAISE EXCEPTION 'Examination closing time has passed.';
    END IF;

    -- Ensure the question belongs to this exam.
    IF NOT EXISTS (
        SELECT 1
        FROM public.questions q
        WHERE q.id = p_question_id
          AND q.exam_id = v_attempt.exam_id
    ) THEN
        RAISE EXCEPTION 'Invalid examination question.';
    END IF;

    -- Ensure the selected option belongs to this question.
    IF p_option_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.question_options o
           WHERE o.id = p_option_id
             AND o.question_id = p_question_id
       )
    THEN
        RAISE EXCEPTION 'Invalid answer option.';
    END IF;

    -- Save the answer or update the previous selection.
    INSERT INTO public.attempt_answers (
        attempt_id,
        question_id,
        selected_option_id,
        is_correct,
        marks_awarded
    )
    VALUES (
        p_attempt_id,
        p_question_id,
        p_option_id,
        NULL,
        0
    )

    ON CONFLICT (attempt_id, question_id)

    DO UPDATE SET
        selected_option_id = EXCLUDED.selected_option_id,
        is_correct = NULL,
        marks_awarded = 0;

    RETURN jsonb_build_object(
        'success', TRUE,
        'message', 'Answer saved successfully.'
    );

END;

$function$;


-- =====================================================
-- 2. SUBMIT AND GRADE THE EXAMINATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.submit_exam(
    p_attempt_id BIGINT,
    p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$

DECLARE

    v_attempt RECORD;
    v_question RECORD;

    v_score NUMERIC(8,2) := 0;
    v_percentage NUMERIC(8,2);

    v_question_count INTEGER;
    v_answer_key_count INTEGER;

    v_correct BOOLEAN;

BEGIN

    -- Require authentication.
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please log in first.';
    END IF;

    -- Lock the attempt.
    SELECT *
    INTO v_attempt

    FROM public.exam_attempts

    WHERE id = p_attempt_id
      AND student_id = auth.uid()

    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Exam attempt not found.';
    END IF;

    IF v_attempt.status <> 'in_progress' THEN
        RAISE EXCEPTION 'This examination has already been submitted.';
    END IF;

    -- The browser's answer payload is deliberately not trusted.
    -- The database grades the answers previously saved by
    -- save_exam_answer.

    -- Check the examination question count.
    SELECT
        COUNT(*)
    INTO v_question_count

    FROM public.questions q

    WHERE q.exam_id = v_attempt.exam_id;

    IF v_question_count = 0 THEN
        RAISE EXCEPTION 'This examination has no questions.';
    END IF;

    -- Check total marks.
    IF v_attempt.total_marks IS NULL
       OR v_attempt.total_marks <= 0
    THEN
        RAISE EXCEPTION 'Invalid examination total marks.';
    END IF;

    -- Verify question marks match the attempt total.
    IF (
        SELECT COALESCE(SUM(q.marks), 0)
        FROM public.questions q
        WHERE q.exam_id = v_attempt.exam_id
    ) <> v_attempt.total_marks
    THEN
        RAISE EXCEPTION 'Examination marks do not match.';
    END IF;

    -- Every question must have an answer key.
    SELECT COUNT(*)
    INTO v_answer_key_count

    FROM public.questions q

    JOIN public.answer_keys ak
        ON ak.question_id = q.id

    WHERE q.exam_id = v_attempt.exam_id;

    IF v_answer_key_count <> v_question_count THEN
        RAISE EXCEPTION 'One or more answer keys are missing.';
    END IF;

    -- Grade every question, including unanswered questions.
    FOR v_question IN

        SELECT
            q.id AS question_id,
            q.marks,
            ak.correct_option_id,
            aa.selected_option_id

        FROM public.questions q

        JOIN public.answer_keys ak
            ON ak.question_id = q.id

        LEFT JOIN public.attempt_answers aa
            ON aa.question_id = q.id
           AND aa.attempt_id = p_attempt_id

        WHERE q.exam_id = v_attempt.exam_id

        ORDER BY q.question_order, q.id

    LOOP

        -- Validate the saved option again.
        IF v_question.selected_option_id IS NOT NULL
           AND NOT EXISTS (
               SELECT 1
               FROM public.question_options o
               WHERE o.id = v_question.selected_option_id
                 AND o.question_id = v_question.question_id
           )
        THEN
            RAISE EXCEPTION 'An invalid saved answer was found.';
        END IF;

        -- Grade on the server.
        v_correct :=
            v_question.selected_option_id IS NOT NULL
            AND v_question.selected_option_id =
                v_question.correct_option_id;

        -- Save grading result.
        INSERT INTO public.attempt_answers (
            attempt_id,
            question_id,
            selected_option_id,
            is_correct,
            marks_awarded
        )

        VALUES (
            p_attempt_id,
            v_question.question_id,
            v_question.selected_option_id,
            v_correct,
            CASE
                WHEN v_correct THEN v_question.marks
                ELSE 0
            END
        )

        ON CONFLICT (attempt_id, question_id)

        DO UPDATE SET
            is_correct = EXCLUDED.is_correct,
            marks_awarded = EXCLUDED.marks_awarded;

        IF v_correct THEN
            v_score := v_score + v_question.marks;
        END IF;

    END LOOP;

    -- Calculate percentage safely.
    v_percentage := ROUND(
        (v_score / v_attempt.total_marks) * 100,
        2
    );

    -- Finalize the attempt.
    UPDATE public.exam_attempts

    SET
        score = v_score,
        status = 'graded',
        submitted_at = clock_timestamp()

    WHERE id = p_attempt_id;

    RETURN jsonb_build_object(
        'success', TRUE,
        'score', v_score,
        'total_marks', v_attempt.total_marks,
        'percentage', v_percentage,
        'message', 'Your examination was submitted successfully.'
    );

END;

$function$;


-- =====================================================
-- 3. SECURE FUNCTION PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
    public.save_exam_answer(BIGINT, BIGINT, BIGINT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.save_exam_answer(BIGINT, BIGINT, BIGINT)
FROM anon;

GRANT EXECUTE ON FUNCTION
    public.save_exam_answer(BIGINT, BIGINT, BIGINT)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.submit_exam(BIGINT, JSONB)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.submit_exam(BIGINT, JSONB)
FROM anon;

GRANT EXECUTE ON FUNCTION
    public.submit_exam(BIGINT, JSONB)
TO authenticated;


-- =====================================================
-- END
-- =====================================================
