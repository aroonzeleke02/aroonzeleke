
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
// PROFILE VALIDATION
// ============================================

function isValidStudentProfile(profile) {
    return (
        profile &&
        profile.role === "student" &&
        profile.id &&
        profile.full_name &&
        profile.grade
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
        .single();

    if (error || !profile) {
        showMessage("Could not load your student profile.", true);
        return null;
    }

    if (profile.role === "admin") {
        const adminLink = get("adminLink");
        if (adminLink) adminLink.hidden = false;

        window.location.href = "admin.html";
        return null;
    }

    if (!isValidStudentProfile(profile)) {
        showMessage(
            "Your account does not have a valid student profile. Please contact the school administrator.",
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
    setText("studentStream", profile.stream || "General");
    setText("studentEmail", user.email || "");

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
        container.textContent = "Could not load subjects.";
        showMessage("Subject loading failed: " + error.message, true);
        return;
    }

    const filteredSubjects = (subjects || []).filter(subject =>
        subject.stream === profile.stream
    );

    if (!filteredSubjects.length) {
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
        container.textContent = "Could not load examinations.";
        showMessage("Examination loading failed: " + error.message, true);
        return;
    }

    const filteredExams = (exams || []).filter(exam =>
        exam.stream === profile.stream
    );

    if (!filteredExams.length) {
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
            "Examination type: " + String(exam.exam_type || "Exam").toUpperCase();

        const duration = document.createElement("p");
        duration.textContent =
            "Duration: " + exam.duration_minutes + " minutes";

        const marks = document.createElement("p");
        marks.textContent = "Total marks: " + exam.total_marks;

        const startLink = document.createElement("a");
        startLink.href = `exam.html?id=${encodeURIComponent(exam.id)}`;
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

        if (error || !data.user) {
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
        console.error("Dashboard error:", error);
        showMessage(
            "An unexpected error occurred while loading your dashboard.",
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
