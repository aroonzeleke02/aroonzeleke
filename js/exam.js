
// ============================================
// DEDU SECONDARY SCHOOL
// STUDENT EXAMINATION SYSTEM
// ============================================

const db = window.deduSupabase;

const get = id => document.getElementById(id);

let currentUser = null;
let currentExam = null;
let currentAttempt = null;

let questions = [];
let remainingSeconds = 0;
let timerInterval = null;

let submitted = false;
let submitting = false;

// Track pending answer saves.
const pendingSaves = new Map();

// ============================================
// MESSAGE DISPLAY
// ============================================

function showMessage(message, isError = false) {
    const element = get("examMessage");

    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "red" : "green";
}

// ============================================
// AUTHENTICATION
// ============================================

async function checkStudent() {
    const {
        data: { user },
        error
    } = await db.auth.getUser();

    if (error || !user) {
        window.location.href = "login.html";
        return false;
    }

    const { data: profile, error: profileError } = await db
        .from("profiles")
        .select("id, full_name, grade, stream, role")
        .eq("id", user.id)
        .single();

    if (profileError || !profile || profile.role !== "student") {
        showMessage("Student account not found.", true);
        return false;
    }

    currentUser = user;
    currentUser.profile = profile;

    return true;
}

// ============================================
// LOAD EXAMINATION
// ============================================

async function loadExam() {
    const params = new URLSearchParams(window.location.search);
    const examId = Number(params.get("id"));

    if (!Number.isSafeInteger(examId) || examId <= 0) {
        showMessage("Invalid examination link.", true);
        return false;
    }

    const { data: exam, error } = await db
        .from("exams")
        .select("*")
        .eq("id", examId)
        .eq("status", "published")
        .single();

    if (error || !exam) {
        showMessage("Examination not found or unavailable.", true);
        return false;
    }

    const profile = currentUser.profile;

    if (
        Number(exam.grade) !== Number(profile.grade) ||
        (exam.stream || null) !== (profile.stream || null)
    ) {
        showMessage(
            "This examination is not assigned to your grade or stream.",
            true
        );
        return false;
    }

    const now = Date.now();

    if (exam.starts_at) {
        const startTime = new Date(exam.starts_at).getTime();

        if (!Number.isFinite(startTime)) {
            showMessage("Invalid examination start date.", true);
            return false;
        }

        if (now < startTime) {
            showMessage("This examination has not started yet.", true);
            return false;
        }
    }

    if (
        !Number.isFinite(Number(exam.duration_minutes)) ||
        Number(exam.duration_minutes) <= 0
    ) {
        showMessage("Invalid examination duration.", true);
        return false;
    }

    if (
        !Number.isFinite(Number(exam.total_marks)) ||
        Number(exam.total_marks) <= 0
    ) {
        showMessage("Invalid examination total marks.", true);
        return false;
    }

    currentExam = exam;

    get("examTitle").textContent = exam.title;
    get("examDescription").textContent = exam.description || "";
    get("examDuration").textContent = exam.duration_minutes;
    get("examTotalMarks").textContent = exam.total_marks;

    return true;
}

// ============================================
// LOAD QUESTIONS AND OPTIONS
// ============================================

async function loadQuestions() {
    const { data, error } = await db
        .from("questions")
        .select(`
            id,
            question_text,
            question_type,
            marks,
            question_order,
            question_options (
                id,
                option_text,
                option_order
            )
        `)
        .eq("exam_id", currentExam.id)
        .order("question_order");

    if (error) {
        showMessage(error.message, true);
        return false;
    }

    questions = (data || []).map(question => ({
        ...question,
        question_options: (question.question_options || [])
            .sort((a, b) => a.option_order - b.option_order)
    }));

    if (questions.length === 0) {
        showMessage("This examination has no questions.", true);
        return false;
    }

    const invalidQuestion = questions.some(question =>
        question.question_type !== "multiple_choice" ||
        question.question_options.length < 2 ||
        !Number.isFinite(Number(question.marks)) ||
        Number(question.marks) <= 0
    );

    if (invalidQuestion) {
        showMessage(
            "Some questions are not configured correctly. Contact your teacher.",
            true
        );
        return false;
    }

    const questionMarks = questions.reduce(
        (total, question) => total + Number(question.marks),
        0
    );

    if (questionMarks !== Number(currentExam.total_marks)) {
        showMessage(
            "Question marks do not match examination total marks.",
            true
        );
        return false;
    }

    return true;
}

// ============================================
// CREATE OR RESUME ATTEMPT
// ============================================

async function createAttempt() {
    const { data: existing, error: existingError } = await db
        .from("exam_attempts")
        .select("*")
        .eq("student_id", currentUser.id)
        .eq("exam_id", currentExam.id)
        .eq("status", "in_progress")
        .order("started_at", { ascending: false })
        .limit(1);

    if (existingError) {
        showMessage(existingError.message, true);
        return false;
    }

    if (existing && existing.length > 0) {
        currentAttempt = existing[0];
        return true;
    }

    // Do not create a new attempt after the deadline.
    if (
        currentExam.ends_at &&
        Date.now() >= new Date(currentExam.ends_at).getTime()
    ) {
        showMessage("The examination deadline has passed.", true);
        return false;
    }

    const { data: attempt, error } = await db
        .from("exam_attempts")
        .insert({
            student_id: currentUser.id,
            exam_id: currentExam.id,
            total_marks: currentExam.total_marks
        })
        .select()
        .single();

    if (!error && attempt) {
        currentAttempt = attempt;
        return true;
    }

    // Another browser tab may have created the attempt.
    const { data: activeAttempt, error: retryError } = await db
        .from("exam_attempts")
        .select("*")
        .eq("student_id", currentUser.id)
        .eq("exam_id", currentExam.id)
        .eq("status", "in_progress")
        .order("started_at", { ascending: false })
        .limit(1);

    if (!retryError && activeAttempt && activeAttempt.length > 0) {
        currentAttempt = activeAttempt[0];
        return true;
    }

    showMessage(
        error?.message || "Could not create examination attempt.",
        true
    );

    return false;
}

// ============================================
// RESTORE SAVED ANSWERS
// ============================================

async function restoreSavedAnswers() {
    const { data, error } = await db
        .from("attempt_answers")
        .select("question_id, selected_option_id")
        .eq("attempt_id", currentAttempt.id);

    if (error) {
        showMessage(
            "Could not restore saved answers: " + error.message,
            true
        );
        return false;
    }

    (data || []).forEach(answer => {
        if (answer.selected_option_id === null) return;

        const radio = document.querySelector(
            `input[name="question-${answer.question_id}"]` +
            `[value="${answer.selected_option_id}"]`
        );

        if (radio) {
            radio.checked = true;
        }
    });

    return true;
}

// ============================================
// DISPLAY QUESTIONS
// ============================================

function renderQuestions() {
    const container = get("questionsContainer");

    container.innerHTML = "";

    questions.forEach((question, index) => {
        const article = document.createElement("article");

        article.className = "card section";

        const heading = document.createElement("h3");

        heading.textContent =
            `Question ${index + 1} (${question.marks} marks)`;

        const paragraph = document.createElement("p");

        paragraph.textContent = question.question_text;

        article.append(heading, paragraph);

        question.question_options.forEach((option, optionIndex) => {
            const label = document.createElement("label");

            label.className = "exam-option";

            const radio = document.createElement("input");

            radio.type = "radio";
            radio.name = `question-${question.id}`;
            radio.value = option.id;

            const text = document.createElement("span");

            const optionLetter = String.fromCharCode(65 + optionIndex);

            text.textContent =
                `${optionLetter}. ${option.option_text}`;

            radio.addEventListener("change", () => {
                saveAnswer(question.id, Number(option.id));
            });

            label.append(radio, text);

            article.appendChild(label);
        });

        container.appendChild(article);
    });
}

// ============================================
// SAVE ANSWER TO SUPABASE
// ============================================

function saveAnswer(questionId, optionId) {
    if (submitted || submitting) {
        return Promise.resolve(false);
    }

    const previousSave = pendingSaves.get(questionId);

    const savePromise = (previousSave || Promise.resolve())
        .catch(() => false)
        .then(async () => {
            if (submitted || submitting) return false;

            const { data, error } = await db.rpc(
                "save_exam_answer",
                {
                    p_attempt_id: currentAttempt.id,
                    p_question_id: questionId,
                    p_option_id: optionId
                }
            );

            if (error) {
                showMessage(
                    "Answer could not be saved: " + error.message,
                    true
                );

                return false;
            }

            if (!data || !data.success) {
                showMessage(
                    "The server did not confirm your saved answer.",
                    true
                );

                return false;
            }

            showMessage("Answer saved.");

            return true;
        });

    pendingSaves.set(questionId, savePromise);

    return savePromise;
}

// ============================================
// WAIT FOR ANSWER SAVES
// ============================================

async function waitForAnswerSaves() {
    const saves = Array.from(pendingSaves.values());

    if (saves.length === 0) return true;

    const results = await Promise.all(saves);

    return results.every(result => result === true);
}

// ============================================
// TIMER
// ============================================

function updateTimerDisplay() {
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;

    get("timer").textContent =
        `Time remaining: ${minutes}:${String(seconds).padStart(2, "0")}`;
}

function startTimer() {
    const startedAt = new Date(currentAttempt.started_at).getTime();

    if (!Number.isFinite(startedAt)) {
        showMessage("Invalid examination start time.", true);
        return;
    }

    const durationSeconds =
        Number(currentExam.duration_minutes) * 60;

    function calculateRemaining() {
        const durationRemaining =
            durationSeconds -
            Math.floor((Date.now() - startedAt) / 1000);

        let remaining = durationRemaining;

        if (currentExam.ends_at) {
            const deadline = new Date(currentExam.ends_at).getTime();

            if (!Number.isFinite(deadline)) {
                return 0;
            }

            const deadlineRemaining =
                Math.floor((deadline - Date.now()) / 1000);

            remaining = Math.min(remaining, deadlineRemaining);
        }

        return Math.max(0, remaining);
    }

    remainingSeconds = calculateRemaining();

    updateTimerDisplay();

    if (remainingSeconds <= 0) {
        submitExam(null, true);
        return;
    }

    timerInterval = setInterval(() => {
        remainingSeconds = calculateRemaining();

        updateTimerDisplay();

        if (remainingSeconds <= 0) {
            clearInterval(timerInterval);
            submitExam(null, true);
        }
    }, 1000);
}

// ============================================
// DISPLAY EXAM RESULT
// ============================================

function displayResult(data) {
    const container = get("questionsContainer");

    container.innerHTML = "";

    const result = document.createElement("div");

    result.className = "card section";

    const heading = document.createElement("h2");
    heading.textContent = "Your Examination Result";

    const score = document.createElement("p");
    score.textContent =
        `Score: ${data.score} / ${data.total_marks}`;

    const percentage = document.createElement("p");
    percentage.textContent =
        `Percentage: ${data.percentage}%`;

    const link = document.createElement("a");

    link.href = "results.html";
    link.textContent = "View All Results";

    result.append(heading, score, percentage, link);

    container.appendChild(result);

    get("timer").textContent = "Examination completed.";

    get("submitExamBtn").hidden = true;
}

// ============================================
// SUBMIT EXAMINATION
// ============================================

async function submitExam(event = null, automatic = false) {
    if (event) {
        event.preventDefault();
    }

    if (submitted || submitting || !currentAttempt) {
        return;
    }

    if (!automatic) {
        const confirmed = window.confirm(
            "Are you sure you want to submit your examination?"
        );

        if (!confirmed) return;
    }

    submitting = true;

    clearInterval(timerInterval);

    get("submitExamBtn").disabled = true;

    showMessage("Saving your answers before submission...");

    const allSaved = await waitForAnswerSaves();

    // Manual submission must not proceed if a save failed.
    // Automatic submission still proceeds because the server
    // grades all answers that were successfully saved.
    if (!allSaved && !automatic) {
        submitting = false;

        get("submitExamBtn").disabled = false;

        showMessage(
            "Some answers could not be saved. Please check your connection, select those answers again, and retry.",
            true
        );

        return;
    }

    if (!allSaved && automatic) {
        showMessage(
            "Time has expired. Submitting the answers already saved..."
        );
    } else {
        showMessage("Submitting and grading your examination...");
    }

    const { data, error } = await db.rpc("submit_exam", {
        p_attempt_id: currentAttempt.id,
        p_answers: []
    });

    if (error) {
        submitting = false;

        get("submitExamBtn").disabled = false;

        showMessage(
            "Submission failed: " + error.message +
            " You can retry submission.",
            true
        );

        return;
    }

    if (!data || !data.success) {
        submitting = false;

        get("submitExamBtn").disabled = false;

        showMessage(
            data?.message ||
            "The server did not confirm your submission. Please try again.",
            true
        );

        return;
    }

    submitted = true;
    submitting = false;

    showMessage("Your examination was submitted successfully.");

    displayResult(data);
}

// ============================================
// LOGOUT
// ============================================

async function logout() {
    if (!submitted && currentAttempt) {
        const confirmed = window.confirm(
            "Your examination may still be in progress. " +
            "Your saved answers will remain available, but your timer will continue. " +
            "Do you want to log out?"
        );

        if (!confirmed) return;
    }

    clearInterval(timerInterval);

    const { error } = await db.auth.signOut();

    if (error) {
        showMessage("Logout failed: " + error.message, true);
        return;
    }

    window.location.href = "login.html";
}

// ============================================
// INITIALIZATION
// ============================================

async function initializeExam() {
    if (!db) {
        showMessage("Supabase is not configured.", true);
        return;
    }

    const authenticated = await checkStudent();

    if (!authenticated) return;

    const examLoaded = await loadExam();

    if (!examLoaded) return;

    const questionsLoaded = await loadQuestions();

    if (!questionsLoaded) return;

    const attemptCreated = await createAttempt();

    if (!attemptCreated) return;

    renderQuestions();

    const answersRestored = await restoreSavedAnswers();

    if (!answersRestored) return;

    get("examForm").addEventListener("submit", event => {
        submitExam(event);
    });

    get("logoutBtn").addEventListener("click", logout);

    get("submitExamBtn").disabled = false;

    showMessage(
        "Your examination is ready. Your answers will be saved automatically."
    );

    startTimer();
}

// ============================================
// START APPLICATION
// ============================================

document.addEventListener(
    "DOMContentLoaded",
    initializeExam
);
