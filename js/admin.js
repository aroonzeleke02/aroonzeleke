
// ============================================
// DEDU ADMIN DASHBOARD
// ============================================

const db = window.deduSupabase;

let adminUser = null;
let subjects = [];
let exams = [];

const get = (id) => document.getElementById(id);

function showMessage(id, message, isError = false) {
    const element = get(id);

    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "red" : "green";
}

function getStream(grade, selectId) {
    if (grade === 9 || grade === 10) {
        return null;
    }

    return get(selectId).value;
}

function updateStreamVisibility(gradeId, groupId) {
    const grade = Number(get(gradeId).value);

    get(groupId).hidden = grade !== 11 && grade !== 12;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// ============================================
// CHECK ADMIN
// ============================================

async function verifyAdmin() {
    const { data: { user }, error } = await db.auth.getUser();

    if (error || !user) {
        window.location.href = "login.html";
        return false;
    }

    const { data: profile, error: profileError } = await db
        .from("profiles")
        .select("full_name, role")
        .eq("id", user.id)
        .single();

    if (profileError || !profile || profile.role !== "admin") {
        alert("Access denied. Administrator account required.");
        window.location.href = "dashboard.html";
        return false;
    }

    adminUser = user;

    showMessage(
        "adminMessage",
        "Welcome, " + profile.full_name
    );

    return true;
}

// ============================================
// LOAD SUBJECTS
// ============================================

async function loadSubjects() {
    const { data, error } = await db
        .from("subjects")
        .select("*")
        .order("grade")
        .order("name");

    if (error) {
        showMessage("adminMessage", error.message, true);
        return;
    }

    subjects = data || [];

    updateSubjectDropdowns();
}

function updateSubjectDropdowns() {
    ["materialSubject", "examSubject"].forEach((id) => {
        const select = get(id);

        if (!select) return;

        select.innerHTML = '<option value="">Choose Subject</option>';

        subjects.forEach((subject) => {
            const option = document.createElement("option");

            option.value = subject.id;
            option.textContent =
                `${subject.name} - Grade ${subject.grade}` +
                (subject.stream ? ` (${subject.stream})` : "");

            select.appendChild(option);
        });
    });
}

function filterSubjectDropdown(gradeId, streamId, subjectId) {
    const grade = Number(get(gradeId).value);
    const stream = getStream(grade, streamId);

    const select = get(subjectId);

    select.innerHTML = '<option value="">Choose Subject</option>';

    subjects
        .filter(subject =>
            subject.grade === grade &&
            subject.stream === stream
        )
        .forEach(subject => {
            const option = document.createElement("option");

            option.value = subject.id;
            option.textContent = subject.name;

            select.appendChild(option);
        });
}

// ============================================
// ADD SUBJECT
// ============================================

async function addSubject(event) {
    event.preventDefault();

    const name = get("subjectName").value.trim();
    const grade = Number(get("subjectGrade").value);
    const stream = getStream(grade, "subjectStream");

    if (!name || !grade) return;

    const { error } = await db
        .from("subjects")
        .insert({
            name,
            grade,
            stream
        });

    if (error) {
        showMessage("adminMessage", error.message, true);
        return;
    }

    get("subjectForm").reset();

    showMessage("adminMessage", "Subject added successfully.");

    await loadSubjects();
}

// ============================================
// UPLOAD LEARNING MATERIAL
// ============================================

async function uploadMaterial(event) {
    event.preventDefault();

    const file = get("materialFile").files[0];

    if (!file) {
        showMessage("adminMessage", "Please select a file.", true);
        return;
    }

    const allowedTypes = [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-powerpoint",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ];

    if (!allowedTypes.includes(file.type)) {
        showMessage("adminMessage", "Unsupported file type.", true);
        return;
    }

    if (file.size > 20 * 1024 * 1024) {
        showMessage("adminMessage", "Maximum file size is 20 MB.", true);
        return;
    }

    const grade = Number(get("materialGrade").value);
    const stream = getStream(grade, "materialStream");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

    const filePath =
        `${grade}/${stream || "General"}/${crypto.randomUUID()}-${safeName}`;

    const { error: uploadError } = await db.storage
        .from("learning-materials")
        .upload(filePath, file);

    if (uploadError) {
        showMessage("adminMessage", uploadError.message, true);
        return;
    }

    const { error: insertError } = await db
        .from("materials")
        .insert({
            title: get("materialTitle").value.trim(),
            description: get("materialDescription").value.trim(),
            file_name: file.name,
            file_path: filePath,
            file_type: file.type,
            grade,
            stream,
            subject_id: Number(get("materialSubject").value),
            uploaded_by: adminUser.id,
            published: true
        });

    if (insertError) {
        showMessage(
            "adminMessage",
            "File uploaded, but saving its database record failed: " +
            insertError.message,
            true
        );
        return;
    }

    get("materialForm").reset();

    showMessage("adminMessage", "Material uploaded successfully.");
}

// ============================================
// CREATE EXAM
// ============================================

async function createExam(event) {
    event.preventDefault();

    const grade = Number(get("examGrade").value);
    const stream = getStream(grade, "examStream");

    const totalMarks = Number(get("examMarks").value);

    const exam = {
        title: get("examTitle").value.trim(),
        description: get("examDescription").value.trim(),
        exam_type: get("examType").value,
        grade,
        stream,
        subject_id: Number(get("examSubject").value),
        duration_minutes: Number(get("examDuration").value),
        total_marks: totalMarks,
        status: "draft",
        created_by: adminUser.id
    };

    if (
        !exam.title ||
        !exam.subject_id ||
        !Number.isFinite(totalMarks) ||
        totalMarks <= 0 ||
        exam.duration_minutes <= 0
    ) {
        showMessage("adminMessage", "Check all examination fields.", true);
        return;
    }

    // Create exams as drafts first.
    // Publish only after their questions and answer keys are ready.

    const { error } = await db
        .from("exams")
        .insert(exam);

    if (error) {
        showMessage("adminMessage", error.message, true);
        return;
    }

    get("examForm").reset();

    showMessage(
        "adminMessage",
        "Exam created as a draft. Add questions before publishing."
    );

    await loadExams();
}

// ============================================
// LOAD EXAMS
// ============================================

async function loadExams() {
    const { data, error } = await db
        .from("exams")
        .select("id, title, grade, stream, status, total_marks")
        .order("created_at", { ascending: false });

    if (error) {
        showMessage("adminMessage", error.message, true);
        return;
    }

    exams = data || [];

    renderExams();
    updateExamDropdown();
}

function renderExams() {
    const container = get("adminExamList");

    container.innerHTML = "";

    if (!exams.length) {
        container.textContent = "No examinations created yet.";
        return;
    }

    exams.forEach(exam => {
        const div = document.createElement("div");

        div.className = "card";

        const title = document.createElement("h3");
        title.textContent = exam.title;

        const details = document.createElement("p");
        details.textContent =
            `Grade ${exam.grade} | ${exam.stream || "General"} | ` +
            `${exam.status} | ${exam.total_marks} marks`;

        const publishButton = document.createElement("button");

        publishButton.type = "button";
        publishButton.textContent =
            exam.status === "published" ? "Already Published" : "Publish";

        publishButton.disabled = exam.status === "published";

        publishButton.addEventListener("click", () => {
            publishExam(exam.id);
        });

        div.append(title, details, publishButton);
        container.appendChild(div);
    });
}

function updateExamDropdown() {
    const select = get("questionExam");

    select.innerHTML = '<option value="">Choose Examination</option>';

    exams.forEach(exam => {
        const option = document.createElement("option");

        option.value = exam.id;
        option.textContent =
            `${exam.title} - Grade ${exam.grade} (${exam.status})`;

        select.appendChild(option);
    });
}

// ============================================
// ADD QUESTION
// ============================================

async function addQuestion(event) {
    event.preventDefault();

    const examId = Number(get("questionExam").value);

    const exam = exams.find(item => item.id === examId);

    if (!exam) {
        showMessage("questionMessage", "Select an examination.", true);
        return;
    }

    if (exam.status !== "draft") {
        showMessage(
            "questionMessage",
            "Questions can only be added to draft examinations.",
            true
        );
        return;
    }

    const questionText = get("questionText").value.trim();
    const marks = Number(get("questionMarks").value);

    const optionValues = {
        A: get("optionA").value.trim(),
        B: get("optionB").value.trim(),
        C: get("optionC").value.trim(),
        D: get("optionD").value.trim()
    };

    const correct = get("correctOption").value;

    if (
        !questionText ||
        !Number.isFinite(marks) ||
        marks <= 0 ||
        Object.values(optionValues).some(value => !value)
    ) {
        showMessage("questionMessage", "Complete every question field.", true);
        return;
    }

    // Calculate the next question order.
    const { count, error: countError } = await db
        .from("questions")
        .select("*", { count: "exact", head: true })
        .eq("exam_id", examId);

    if (countError) {
        showMessage("questionMessage", countError.message, true);
        return;
    }

    const { data: question, error: questionError } = await db
        .from("questions")
        .insert({
            exam_id: examId,
            question_text: questionText,
            marks,
            question_order: (count || 0) + 1
        })
        .select()
        .single();

    if (questionError) {
        showMessage("questionMessage", questionError.message, true);
        return;
    }

    const options = Object.entries(optionValues).map(
        ([label, text], index) => ({
            question_id: question.id,
            option_label: label,
            option_text: text,
            option_order: index + 1
        })
    );

    const { data: savedOptions, error: optionsError } = await db
        .from("question_options")
        .insert(options)
        .select();

    if (optionsError) {
        showMessage(
            "questionMessage",
            "Question saved, but its options failed: " + optionsError.message,
            true
        );
        return;
    }

    const correctOption = savedOptions.find(
        option => option.option_label === correct
    );

    const { error: keyError } = await db
        .from("answer_keys")
        .insert({
            question_id: question.id,
            correct_option_id: correctOption.id
        });

    if (keyError) {
        showMessage(
            "questionMessage",
            "Question and options saved, but answer key failed: " +
            keyError.message,
            true
        );
        return;
    }

    get("questionForm").reset();

    showMessage(
        "questionMessage",
        "Question and answer key saved successfully."
    );
}

// ============================================
// PUBLISH EXAM
// ============================================

async function publishExam(examId) {
    const exam = exams.find(item => item.id === examId);

    if (!exam || exam.status !== "draft") return;

    const { data: questions, error } = await db
        .from("questions")
        .select("id, marks")
        .eq("exam_id", examId);

    if (error) {
        showMessage("adminMessage", error.message, true);
        return;
    }

    if (!questions || questions.length === 0) {
        showMessage(
            "adminMessage",
            "Add questions before publishing this examination.",
            true
        );
        return;
    }

    const { data: keys, error: keyError } = await db
        .from("answer_keys")
        .select("question_id")
        .in("question_id", questions.map(q => q.id));

    if (keyError) {
        showMessage("adminMessage", keyError.message, true);
        return;
    }

    if (keys.length !== questions.length) {
        showMessage(
            "adminMessage",
            "Some questions are missing correct answers.",
            true
        );
        return;
    }

    const questionTotal = questions.reduce(
        (sum, question) => sum + Number(question.marks),
        0
    );

    if (Math.abs(questionTotal - Number(exam.total_marks)) > 0.01) {
        showMessage(
            "adminMessage",
            `Question marks total ${questionTotal}, but the exam is worth ${exam.total_marks}.`,
            true
        );
        return;
    }

    const { error: updateError } = await db
        .from("exams")
        .update({ status: "published" })
        .eq("id", examId);

    if (updateError) {
        showMessage("adminMessage", updateError.message, true);
        return;
    }

    showMessage("adminMessage", "Examination published successfully.");

    await loadExams();
}

// ============================================
// LOGOUT
// ============================================

async function logout() {
    await db.auth.signOut();
    window.location.href = "login.html";
}

// ============================================
// INITIALIZATION
// ============================================

async function initializeAdmin() {
    if (!db) {
        showMessage("adminMessage", "Supabase is not configured.", true);
        return;
    }

    const allowed = await verifyAdmin();

    if (!allowed) return;

    await loadSubjects();
    await loadExams();

    get("subjectForm").addEventListener("submit", addSubject);
    get("materialForm").addEventListener("submit", uploadMaterial);
    get("examForm").addEventListener("submit", createExam);
    get("questionForm").addEventListener("submit", addQuestion);

    get("logoutBtn").addEventListener("click", logout);

    get("subjectGrade").addEventListener("change", () => {
        updateStreamVisibility("subjectGrade", "subjectStreamGroup");
    });

    get("materialGrade").addEventListener("change", () => {
        updateStreamVisibility("materialGrade", "materialStreamGroup");

        filterSubjectDropdown(
            "materialGrade",
            "materialStream",
            "materialSubject"
        );
    });

    get("materialStream").addEventListener("change", () => {
        filterSubjectDropdown(
            "materialGrade",
            "materialStream",
            "materialSubject"
        );
    });

    get("examGrade").addEventListener("change", () => {
        updateStreamVisibility("examGrade", "examStreamGroup");

        filterSubjectDropdown(
            "examGrade",
            "examStream",
            "examSubject"
        );
    });

    get("examStream").addEventListener("change", () => {
        filterSubjectDropdown(
            "examGrade",
            "examStream",
            "examSubject"
        );
    });
}

document.addEventListener("DOMContentLoaded", initializeAdmin);
