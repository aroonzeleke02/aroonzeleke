
/* ==========================================
   DEDU SECONDARY SCHOOL
   STUDENT EXAMINATION RESULTS
========================================== */

"use strict";

// ==========================================
// SUPABASE CONFIGURATION
// ==========================================

const db = window.deduSupabase;

const get = (id) => document.getElementById(id);

// ==========================================
// MESSAGE DISPLAY
// ==========================================

function showResultsMessage(message, type = "info") {
    const element = get("resultsMessage");

    if (!element) return;

    element.textContent = message;
    element.className = `message ${type}`;
}

// ==========================================
// SAFE TEXT DISPLAY
// ==========================================

function setText(id, value) {
    const element = get(id);

    if (element) {
        element.textContent = value;
    }
}

// ==========================================
// INITIALIZE EMPTY RESULTS
// ==========================================

function initializeEmptyResults() {
    setText("studentName", "Loading...");
    setText("studentId", "Loading...");
    setText("studentGrade", "Loading...");
    setText("studentStream", "-");

    setText("completedExams", "0");
    setText("averageScore", "0%");
    setText("totalMarks", "0");

    const table = get("resultsTableBody");

    if (table) {
        table.textContent = "";

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 6;
        cell.textContent = "Loading results...";

        row.appendChild(cell);
        table.appendChild(row);
    }
}

// ==========================================
// DISPLAY STUDENT PROFILE
// ==========================================

function displayStudentProfile(profile) {
    setText("studentName", profile.full_name || "Unknown");
    setText("studentId", profile.student_id || "Not assigned");

    setText(
        "studentGrade",
        profile.grade ? `Grade ${profile.grade}` : "Not assigned"
    );

    setText(
        "studentStream",
        Number(profile.grade) <= 10
            ? "General"
            : profile.stream || "Not assigned"
    );
}

// ==========================================
// LOAD STUDENT PROFILE
// ==========================================

async function loadStudentProfile(user) {
    const { data: profile, error } = await db
        .from("profiles")
        .select(`
            id,
            student_id,
            full_name,
            grade,
            stream,
            role
        `)
        .eq("id", user.id)
        .maybeSingle();

    if (error) {
        console.error("PROFILE DATABASE ERROR:", {
            message: error.message,
            code: error.code,
            details: error.details,
            hint: error.hint,
            userId: user.id
        });

        showResultsMessage(
            `Profile loading failed: ${error.message} (Code: ${error.code || "unknown"})`,
            "error"
        );

        return null;
    }

    if (!profile) {
        console.error("PROFILE NOT FOUND:", user.id);

        showResultsMessage(
            "No student profile was found for this account. Please contact the school administrator.",
            "error"
        );

        return null;
    }

    if (profile.role === "admin") {
        window.location.href = "admin.html";
        return null;
    }

    if (
        profile.role !== "student" ||
        !profile.full_name ||
        !profile.grade
    ) {
        console.error("INVALID STUDENT PROFILE:", profile);

        showResultsMessage(
            "Your student profile is incomplete or invalid. Contact the administrator.",
            "error"
        );

        return null;
    }

    console.log("STUDENT PROFILE LOADED:", profile);

    displayStudentProfile(profile);

    return profile;
}

// ==========================================
// LOAD EXAMINATION ATTEMPTS
// ==========================================

async function loadExamAttempts(user) {
    const { data: attempts, error } = await db
        .from("exam_attempts")
        .select(`
            id,
            student_id,
            score,
            total_marks,
            status,
            submitted_at,
            exams (
                title,
                exam_type,
                subjects (
                    name
                )
            )
        `)
        .eq("student_id", user.id)
        .eq("status", "graded")
        .order("submitted_at", {
            ascending: false
        });

    if (error) {
        console.error("EXAM ATTEMPTS DATABASE ERROR:", {
            message: error.message,
            code: error.code,
            details: error.details,
            hint: error.hint
        });

        showResultsMessage(
            `Unable to load examination history: ${error.message}`,
            "error"
        );

        return null;
    }

    return attempts || [];
}

// ==========================================
// DISPLAY EXAMINATION RESULTS
// ==========================================

function displayResults(attempts) {
    const table = get("resultsTableBody");

    if (!table) {
        console.error("resultsTableBody element not found.");
        return;
    }

    table.textContent = "";

    // Only count graded examinations.
    const completed = attempts.length;

    const earnedMarks = attempts.reduce(
        (sum, attempt) => sum + Number(attempt.score || 0),
        0
    );

    const possibleMarks = attempts.reduce(
        (sum, attempt) => sum + Number(attempt.total_marks || 0),
        0
    );

    const average = possibleMarks > 0
        ? (earnedMarks / possibleMarks) * 100
        : 0;

    setText("completedExams", completed);
    setText("averageScore", `${average.toFixed(1)}%`);
    setText("totalMarks", earnedMarks.toFixed(2));

    // No completed examinations
    if (completed === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 6;
        cell.textContent =
            "You have no graded examinations yet.";

        row.appendChild(cell);
        table.appendChild(row);

        return;
    }

    // Display each examination
    attempts.forEach(attempt => {
        const exam = attempt.exams || {};

        const subject =
            exam.subjects?.name || "General";

        const row = document.createElement("tr");

        const titleCell = document.createElement("td");
        titleCell.textContent =
            exam.title || "Examination";

        const subjectCell = document.createElement("td");
        subjectCell.textContent = subject;

        const typeCell = document.createElement("td");
        typeCell.textContent =
            String(exam.exam_type || "Exam").toUpperCase();

        const scoreCell = document.createElement("td");
        scoreCell.textContent =
            Number(attempt.score || 0).toFixed(2);

        const marksCell = document.createElement("td");
        marksCell.textContent =
            Number(attempt.total_marks || 0).toFixed(2);

        const dateCell = document.createElement("td");

        dateCell.textContent = attempt.submitted_at
            ? new Date(attempt.submitted_at).toLocaleDateString()
            : "Not available";

        row.append(
            titleCell,
            subjectCell,
            typeCell,
            scoreCell,
            marksCell,
            dateCell
        );

        table.appendChild(row);
    });
}

// ==========================================
// LOGOUT
// ==========================================

async function logout() {
    if (!db) return;

    const button = get("logoutBtn");

    if (button) {
        button.disabled = true;
    }

    try {
        const { error } = await db.auth.signOut();

        if (error) {
            console.error("LOGOUT ERROR:", error);

            showResultsMessage(
                "Logout failed: " + error.message,
                "error"
            );

            if (button) button.disabled = false;

            return;
        }

        window.location.href = "login.html";

    } catch (error) {
        console.error("LOGOUT ERROR:", error);

        showResultsMessage(
            "Unexpected logout error: " + error.message,
            "error"
        );

        if (button) button.disabled = false;
    }
}

// ==========================================
// INITIALIZE RESULTS PAGE
// ==========================================

async function initializeResults() {
    initializeEmptyResults();

    if (!db) {
        showResultsMessage(
            "Supabase is not configured. Check your configuration files.",
            "error"
        );

        return;
    }

    try {
        showResultsMessage(
            "Checking your account...",
            "info"
        );

        // 1. Check authentication
        const { data: authData, error: authError } =
            await db.auth.getUser();

        if (authError) {
            console.error("AUTHENTICATION ERROR:", authError);

            showResultsMessage(
                "Authentication error: " + authError.message,
                "error"
            );

            return;
        }

        if (!authData.user) {
            window.location.href = "login.html";
            return;
        }

        const user = authData.user;

        console.log("AUTHENTICATED USER:", user.id);

        // 2. Load student profile
        showResultsMessage(
            "Loading your student profile...",
            "info"
        );

        const profile = await loadStudentProfile(user);

        if (!profile) return;

        // 3. Load examination attempts
        showResultsMessage(
            "Loading your examination history...",
            "info"
        );

        const attempts = await loadExamAttempts(user);

        if (attempts === null) return;

        // 4. Display results
        displayResults(attempts);

        showResultsMessage(
            "Your examination results have been loaded successfully.",
            "success"
        );

        console.log("RESULTS PAGE INITIALIZED SUCCESSFULLY.");

    } catch (error) {
        console.error("RESULTS PAGE ERROR:", error);

        showResultsMessage(
            "Unexpected error: " + error.message,
            "error"
        );
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
    const logoutButton = get("logoutBtn");

    if (logoutButton) {
        logoutButton.addEventListener("click", logout);
    }

    initializeResults();
});
