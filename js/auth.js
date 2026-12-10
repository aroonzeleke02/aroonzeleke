
/* =========================================
   DEDU SECONDARY SCHOOL
   AUTHENTICATION SYSTEM
========================================= */

const supabaseClient = window.deduSupabase;


// 1. CHECK DATABASE CONNECTION

function requireSupabase() {

    if (!supabaseClient) {
        showMessage(
            "Database connection unavailable. Please try again later."
        );

        return false;
    }

    return true;
}


// 2. DISPLAY MESSAGES

function showMessage(message, type = "error") {

    const messageBox = document.getElementById("form-message");

    if (!messageBox) return;

    messageBox.textContent = message;

    messageBox.className = `form-message ${type}`;

}


// 3. BUTTON LOADING

function setButtonLoading(button, loading, normalText) {

    if (!button) return;

    button.disabled = loading;

    button.textContent = loading
        ? "Please wait..."
        : normalText;

}


// 4. REGISTRATION GRADE AND STREAM

const gradeSelect = document.getElementById("grade");

const streamGroup = document.getElementById("stream-group");

const streamSelect = document.getElementById("stream");


if (gradeSelect && streamGroup && streamSelect) {

    gradeSelect.addEventListener("change", function () {

        const grade = this.value;

        const requiresStream =
            grade === "11" || grade === "12";

        streamGroup.hidden = !requiresStream;

        streamSelect.required = requiresStream;

        if (!requiresStream) {
            streamSelect.value = "";
        }

    });

}


// 5. STUDENT REGISTRATION

const registerForm = document.getElementById("register-form");


if (registerForm) {

    registerForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        if (!requireSupabase()) return;

        const fullName = document
            .getElementById("full-name")
            .value.trim();

        const email = document
            .getElementById("email")
            .value.trim();

        const grade = gradeSelect.value;

        const stream = streamSelect.value;

        const password = document
            .getElementById("password")
            .value;

        const confirmPassword = document
            .getElementById("confirm-password")
            .value;

        const button = document.getElementById("register-button");


        if (fullName.length < 3) {
            showMessage("Please enter your full name.");
            return;
        }

        if (!["9", "10", "11", "12"].includes(grade)) {
            showMessage("Please select a valid grade.");
            return;
        }

        if (
            (grade === "11" || grade === "12") &&
            !["social", "natural"].includes(stream)
        ) {
            showMessage("Please select your stream.");
            return;
        }

        if (password.length < 8) {
            showMessage("Password must contain at least 8 characters.");
            return;
        }

        if (password !== confirmPassword) {
            showMessage("Passwords do not match.");
            return;
        }

        setButtonLoading(
            button,
            true,
            "Create Student Account"
        );

        try {

            const { data, error } =
                await supabaseClient.auth.signUp({

                    email: email,

                    password: password,

                    options: {

                        data: {

                            full_name: fullName,

                            grade: Number(grade),

                            stream:
                                grade === "11" || grade === "12"
                                    ? stream
                                    : null

                        }

                    }

                });

            if (error) throw error;

            if (!data.user) {
                throw new Error("Account creation failed.");
            }

            if (data.session) {

                showMessage(
                    "Registration successful! Welcome to DEDU.",
                    "success"
                );

                window.location.href = "dashboard.html";

            } else {

                showMessage(
                    "Registration successful! Check your email to confirm your account.",
                    "success"
                );

                registerForm.reset();

                if (streamGroup) {
                    streamGroup.hidden = true;
                }

            }

        } catch (error) {

            showMessage(
                error.message || "Registration failed."
            );

        } finally {

            setButtonLoading(
                button,
                false,
                "Create Student Account"
            );

        }

    });

}


// 6. STUDENT LOGIN

const loginForm = document.getElementById("login-form");


if (loginForm) {

    loginForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        if (!requireSupabase()) return;

        const email = document
            .getElementById("email")
            .value.trim();

        const password = document
            .getElementById("password")
            .value;

        const button = document.getElementById("login-button");

        setButtonLoading(
            button,
            true,
            "Login to Your Account"
        );

        try {

            const { data, error } =
                await supabaseClient.auth.signInWithPassword({

                    email: email,

                    password: password

                });

            if (error) throw error;

            if (!data.session) {
                throw new Error("Login session was not created.");
            }

            showMessage(
                "Login successful! Welcome back.",
                "success"
            );

            window.location.href = "dashboard.html";

        } catch (error) {

            showMessage(
                error.message || "Login failed."
            );

        } finally {

            setButtonLoading(
                button,
                false,
                "Login to Your Account"
            );

        }

    });

}
