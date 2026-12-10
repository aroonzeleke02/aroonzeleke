
// ==========================================
// DEDU SCHOOL - STUDENT RESULTS
// ==========================================

const supabaseClient = window.deduSupabase;

const resultsMessage = document.getElementById("resultsMessage");
const resultsTableBody = document.getElementById("resultsTableBody");

function showResultsMessage(message, type = "info") {
    resultsMessage.textContent = message;
    resultsMessage.className = `message ${type}`;
}

function escapeResultHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

async function loadResults() {
    if (!supabaseClient) {
        showResultsMessage("Supabase is not configured.", "error");
        return;
    }

    const { data: authData, error: authError } =
        await supabaseClient.auth.getUser();

    if (authError || !authData.user) {
        window.location.href = "login.html";
        return;
    }

    const user = authData.user;

    const { data: profile, error: profileError } =
        await supabaseClient
            .from("profiles")
            .select("full_name, student_id, grade, stream")
            .eq("id", user.id)
            .single();

    if (profileError || !profile) {
        showResultsMessage("Unable to load your student profile.", "error");
        return;
    }

    document.getElementById("studentName").textContent =
        profile.full_name;

    document.getElementById("studentId").textContent =
        profile.student_id;

    document.getElementById("studentGrade").textContent =
        `Grade ${profile.grade}`;

    document.getElementById("studentStream").textContent =
        profile.stream || "Not applicable";

    const { data: attempts, error: attemptsError } =
        await supabaseClient
            .from("exam_attempts")
            .select(`
                id,
                score,
                total_marks,
                status,
                submitted_at,
                exams (
                    title,
                    exam_type,
                    subjects(name)
                )
            `)
            .eq("student_id", user.id)
            .eq("status", "graded")
            .order("submitted_at", { ascending: false });

    if (attemptsError) {
        console.error(attemptsError);
        showResultsMessage("Unable to load your results.", "error");
        return;
    }

    displayResults(attempts || []);
}

function displayResults(attempts) {
    resultsTableBody.innerHTML = "";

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

    document.getElementById("completedExams").textContent = completed;

    document.getElementById("averageScore").textContent =
        `${average.toFixed(1)}%`;

    document.getElementById("totalMarks").textContent =
        earnedMarks.toFixed(2);

    if (completed === 0) {
        resultsTableBody.innerHTML = `
            <tr>
                <td colspan="6">You have no completed examinations yet.</td>
            </tr>
        `;
        return;
    }

    attempts.forEach(attempt => {
        const exam = attempt.exams || {};
        const subject = exam.subjects?.name || "General";

        const row = document.createElement("tr");

        const date = attempt.submitted_at
            ? new Date(attempt.submitted_at).toLocaleDateString()
            : "Not available";

        row.innerHTML = `
            <td>${escapeResultHTML(exam.title || "Examination")}</td>
            <td>${escapeResultHTML(subject)}</td>
            <td>${escapeResultHTML(
                (exam.exam_type || "").toUpperCase()
            )}</td>
            <td>${Number(attempt.score || 0).toFixed(2)}</td>
            <td>${Number(attempt.total_marks || 0).toFixed(2)}</td>
            <td>${escapeResultHTML(date)}</td>
        `;

        resultsTableBody.appendChild(row);
    });
}

document.getElementById("logoutBtn").addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "login.html";
});

loadResults();
