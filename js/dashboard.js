
// ============================================
// DEDU STUDENT DASHBOARD
// ============================================

const db = window.deduSupabase;

const get = (id) => document.getElementById(id);

// ============================================
// MESSAGE
// ============================================

function showMessage(message, isError = false) {
    const element = get("dashboardMessage");

    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "red" : "green";
}

// ============================================
// NORMALIZE STREAM
// ============================================

function normalizeStream(stream) {
    return String(stream || "").trim().toLowerCase();
}

// ============================================
// CHECK SUBJECT / EXAM STREAM
// ============================================

function matchesStudentStream(itemStream, profile) {
    const item = normalizeStream(itemStream);
    const student = normalizeStream(profile.stream);

    // Grades 9–10: General
    if (Number(profile.grade) <= 10) {
        return item === "" || item === "general";
    }

    // Grades 11–12:
    // Common subjects may have NULL, common, or both.
    return (
        item === "" ||
        item === "common" ||
        item === "both" ||
        item === student
    );
}

// ============================================
// VALIDATE PROFILE
// ============================================

function isValidStudentProfile(profile) {
    return Boolean(
        profile &&
        profile.id &&
        profile.full_name &&
        profile.grade &&
        profile.role === "student"
    );
}

// ============================================
// LOAD STUDENT PROFILE
// ============================================

async function loadProfile(user) {
    const { data: profile, error } = await db
        .from("profiles")
        .select("id, student_id, full_name, grade, stream, role")
        .eq("id", user.id)
        .maybeSingle();

    if (error) {
        console.error("PROFILE LOADING ERROR:", error);

        showMessage(
            `Profile error: ${error.message} (Code: ${error.code || "unknown"})`,
            true
        );

        return null;
    }

    if (!profile) {
        console.error("No profile found for user:", user.id);

        showMessage(
            "Your account has no student profile. Please contact the school administrator.",
            true
        );

        return null;
    }

    // Redirect administrators
    if (profile.role === "admin") {
        window.location.href = "admin.html";
        return null;
    }

    if (!isValidStudentProfile(profile)) {
        console.error("Invalid student profile:", profile);

        showMessage(
            "Your student profile is incomplete or invalid. Contact the administrator.",
            true
        );

        return null;
    }

    const setText = (id, value) => {
        const element = get(id);
        if (element) element.textContent = value;
    };

    setText("welcomeName", profile.full_name);
    setText("studentName", profile.full_name);
    setText("studentId", profile.student_id || "Not assigned");
    setText("studentGrade", `Grade ${profile.grade}`);

    setText(
        "studentStream",
        Number(profile.grade) <= 10
            ? "General"
            : profile.stream
    );

    setText("studentEmail", user.email || "");

    console.log("STUDENT PROFILE LOADED:", profile);

    return profile;
}

// ============================================
// LOAD SUBJECTS
// ============================================

async function loadSubjects(profile) {
    const container = get("subjectsContainer");

    if (!container) return;

    container.textContent = "Loading subjects...";

    const { data: subjects, error } = await db
        .from("subjects")
        .select("id, name, grade, stream")
        .eq("grade", profile.grade)
        .order("name");

    if (error) {
        console.error("SUBJECT LOADING ERROR:", error);

        container.textContent = "Could not load subjects.";

        showMessage(
            `Subject error: ${error.message}`,
            true
        );

        return;
    }

    const filteredSubjects = (subjects || []).filter(subject =>
        matchesStudentStream(subject.stream, profile)
    );

    if (filteredSubjects.length === 0) {
        container.textContent =
            "No subjects have been added for your grade and stream yet.";

        return;
    }

    container.replaceChildren();

    filteredSubjects.forEach(subject => {
        const card = document.createElement("div");
        card.className = "card";

        const heading = document.createElement("h3");
        heading.textContent = subject.name;

        const details = document.createElement("p");

        details.textContent =
            `Grade ${subject.grade} | ${subject.stream || "General"}`;

        const materialLink = document.createElement("a");

        materialLink.href =
            `materials.html?subject=${encodeURIComponent(subject.id)}`;

        materialLink.textContent = "Study Materials";
        materialLink.className = "btn btn-primary";

        const examLink = document.createElement("a");

        examLink.href =
            `exam.html?subject=${encodeURIComponent(subject.id)}`;

        examLink.textContent = "View Examinations";
        examLink.className = "btn";

        card.append(
            heading,
            details,
            materialLink,
            document.createElement("br"),
            examLink
        );

        container.appendChild(card);
    });

    console.log("SUBJECTS LOADED:", filteredSubjects.length);
}

// ============================================
// LOAD EXAMINATIONS
// ============================================

async function loadExaminations(profile) {
    const container = get("examinationsContainer");

    if (!container) return;

    container.textContent = "Loading examinations...";

    const { data: exams, error } = await db
        .from("exams")
        .select(`
            id,
            title,
            description,
            exam_type,
            grade,
            stream,
            duration_minutes,
            total_marks,
            subject_id,
            starts_at,
            ends_at,
            subjects(name)
        `)
        .eq("grade", profile.grade)
        .eq("status", "published")
        .order("created_at", { ascending: false });

    if (error) {
        console.error("EXAM LOADING ERROR:", error);

        container.textContent = "Could not load examinations.";

        showMessage(
            `Examination error: ${error.message}`,
            true
        );

        return;
    }

    const filteredExams = (exams || []).filter(exam =>
        matchesStudentStream(exam.stream, profile)
    );

    if (filteredExams.length === 0) {
        container.textContent =
            "There are no published examinations available yet.";

        return;
    }

    container.replaceChildren();

    filteredExams.forEach(exam => {
        const card = document.createElement("div");
        card.className = "card";

        const title = document.createElement("h3");
        title.textContent = exam.title;

        const subject = document.createElement("p");

        subject.textContent =
            "Subject: " + (exam.subjects?.name || "General");

        const type = document.createElement("p");

        type.textContent =
            "Examination type: " +
            String(exam.exam_type || "Exam").toUpperCase();

        const duration = document.createElement("p");

        duration.textContent =
            "Duration: " + exam.duration_minutes + " minutes";

        const marks = document.createElement("p");

        marks.textContent =
            "Total marks: " + exam.total_marks;

        const startLink = document.createElement("a");

        startLink.href =
            `exam.html?id=${encodeURIComponent(exam.id)}`;

        startLink.textContent = "Open Examination";
        startLink.className = "btn btn-primary";

        card.append(
            title,
            subject,
            type,
            duration,
            marks,
            startLink
        );

        container.appendChild(card);
    });

    console.log("EXAMINATIONS LOADED:", filteredExams.length);
}

// ============================================
// LOGOUT
// ============================================

async function logout() {
    if (!db) return;

    const button = get("logoutBtn");

    if (button) button.disabled = true;

    const { error } = await db.auth.signOut();

    if (error) {
        console.error("LOGOUT ERROR:", error);

        showMessage(error.message, true);

        if (button) button.disabled = false;

        return;
    }

    window.location.href = "login.html";
}

// ============================================
// INITIALIZE DASHBOARD
// ============================================

async function initializeDashboard() {
    if (!db) {
        showMessage("Supabase is not configured.", true);
        return;
    }

    try {
        const { data, error } = await db.auth.getUser();

        if (error) {
            console.error("AUTHENTICATION ERROR:", error);
            showMessage("Authentication error: " + error.message, true);
            return;
        }

        if (!data.user) {
            window.location.href = "login.html";
            return;
        }

        const profile = await loadProfile(data.user);

        if (!profile) return;

        await Promise.all([
            loadSubjects(profile),
            loadExaminations(profile)
        ]);

        showMessage("Welcome to your student dashboard.");

        const logoutButton = get("logoutBtn");

        if (logoutButton) {
            logoutButton.addEventListener("click", logout);
        }

    } catch (error) {
        console.error("DASHBOARD ERROR:", error);

        showMessage(
            "Unexpected dashboard error: " + error.message,
            true
        );
    }
}

// ============================================
// START DASHBOARD
// ============================================

document.addEventListener(
    "DOMContentLoaded",
    initializeDashboard
);
