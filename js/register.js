
// ==========================================
// DEDU SCHOOL - STUDENT REGISTRATION
// ==========================================

const supabaseClient = window.deduSupabase;

const registerForm = document.getElementById("registerForm");
const registerMessage = document.getElementById("registerMessage");

function showRegisterMessage(message, type = "info") {
    if (!registerMessage) return;

    registerMessage.textContent = message;
    registerMessage.className = `message ${type}`;
}

function setupRegistrationStream() {
    const gradeInput = document.getElementById("grade");
    const streamGroup = document.getElementById("streamGroup");
    const streamInput = document.getElementById("stream");

    if (!gradeInput || !streamGroup || !streamInput) return;

    gradeInput.addEventListener("change", () => {
        const grade = Number(gradeInput.value);
        const needsStream = [11, 12].includes(grade);

        streamGroup.hidden = !needsStream;
        streamInput.required = needsStream;

        if (!needsStream) {
            streamInput.value = "";
        }
    });
}

async function registerStudent(event) {
    event.preventDefault();

    const submitButton = registerForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;

    try {
        if (!supabaseClient) {
            throw new Error("Supabase connection is not configured.");
        }

        const fullName = document.getElementById("fullName")
            .value.trim();

        const email = document.getElementById("email")
            .value.trim();

        const grade = Number(
            document.getElementById("grade").value
        );

        const password = document.getElementById("password").value;

        const confirmPassword =
            document.getElementById("confirmPassword").value;

        const streamInput = document.getElementById("stream");

        const stream = [11, 12].includes(grade)
            ? streamInput.value
            : null;

        if (!fullName || !email || !password) {
            throw new Error("Please complete all required fields.");
        }

        if (![9, 10, 11, 12].includes(grade)) {
            throw new Error("Please select a valid grade.");
        }

        if ([11, 12].includes(grade) &&
            !["Natural", "Social"].includes(stream)) {
            throw new Error("Please select your stream.");
        }

        if (password.length < 8) {
            throw new Error("Password must contain at least 8 characters.");
        }

        if (password !== confirmPassword) {
            throw new Error("Passwords do not match.");
        }

        showRegisterMessage("Creating your student account...");

        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: fullName,
                    grade,
                    stream
                }
            }
        });

        if (error) throw error;

        if (data.session) {
            showRegisterMessage(
                "Registration successful! Opening your dashboard...",
                "success"
            );

            window.location.href = "dashboard.html";
        } else {
            showRegisterMessage(
                "Registration submitted. Check your email to confirm your account before logging in.",
                "success"
            );

            registerForm.reset();
            document.getElementById("streamGroup").hidden = true;
        }

    } catch (error) {
        console.error(error);
        showRegisterMessage(
            error.message || "Registration failed.",
            "error"
        );
    } finally {
        submitButton.disabled = false;
    }
}

if (registerForm) {
    setupRegistrationStream();
    registerForm.addEventListener("submit", registerStudent);
}
