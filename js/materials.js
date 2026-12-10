
/* =========================================
   DEDU SECONDARY SCHOOL
   LEARNING MATERIALS
========================================= */

const db = window.deduSupabase;

const materialsContainer = document.getElementById("materialsContainer");
const materialsMessage = document.getElementById("materialsMessage");
const materialsGrade = document.getElementById("materialsGrade");
const materialsStream = document.getElementById("materialsStream");
const materialSearch = document.getElementById("materialSearch");
const logoutBtn = document.getElementById("logoutBtn");

let currentMaterials = [];


/* =========================================
   DISPLAY MESSAGE
========================================= */

function showMaterialsMessage(message, type = "info") {
    materialsMessage.textContent = message;
    materialsMessage.className = `message ${type}`;
}


/* =========================================
   HTML SAFETY
========================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


/* =========================================
   LOAD STUDENT PROFILE
========================================= */

async function loadStudentProfile(user) {

    const { data: profile, error } = await db
        .from("profiles")
        .select("id, full_name, grade, stream, role")
        .eq("id", user.id)
        .single();

    if (error) {
        throw error;
    }

    if (!profile) {
        throw new Error("Student profile not found.");
    }

    materialsGrade.textContent = `Grade ${profile.grade}`;
    materialsStream.textContent = profile.stream || "General";

    return profile;
}


/* =========================================
   LOAD LEARNING MATERIALS
========================================= */

async function loadMaterials(profile) {

    materialsContainer.innerHTML = `
        <div class="card">
            <p>Loading learning materials...</p>
        </div>
    `;

    let query = db
        .from("materials")
        .select(`
            id,
            title,
            description,
            file_name,
            file_path,
            file_type,
            grade,
            stream,
            created_at,
            subjects(name)
        `)
        .eq("published", true)
        .eq("grade", profile.grade)
        .order("created_at", { ascending: false });

    // Grades 11 and 12 must match their own stream.
    // Grades 9 and 10 use General (NULL stream).
    if (profile.grade >= 11) {
        query = query.eq("stream", profile.stream);
    } else {
        query = query.is("stream", null);
    }

    const { data, error } = await query;

    if (error) {
        console.error("Materials loading error:", error);
        throw error;
    }

    currentMaterials = data || [];

    displayMaterials(currentMaterials);
}


/* =========================================
   DISPLAY MATERIALS
========================================= */

function displayMaterials(materials) {

    materialsContainer.innerHTML = "";

    if (!materials.length) {
        materialsContainer.innerHTML = `
            <div class="card">
                <h3>No Materials Available</h3>
                <p>
                    There are currently no published materials
                    for your grade and stream.
                </p>
            </div>
        `;

        return;
    }

    materials.forEach(material => {

        const card = document.createElement("div");

        card.className = "card material-card";

        const subjectName =
            material.subjects?.name || "General";

        const fileType =
            (material.file_type || "").toLowerCase();

        let icon = "📄";

        if (fileType.includes("pdf")) {
            icon = "📕";
        } else if (
            fileType.includes("powerpoint") ||
            fileType.includes("presentation")
        ) {
            icon = "📊";
        } else if (
            fileType.includes("word") ||
            fileType.includes("document")
        ) {
            icon = "📝";
        }

        card.innerHTML = `
            <div class="material-icon">${icon}</div>

            <h3>${escapeHTML(material.title)}</h3>

            <p>
                ${escapeHTML(material.description || "No description available.")}
            </p>

            <p>
                <strong>Subject:</strong>
                ${escapeHTML(subjectName)}
            </p>

            <p>
                <strong>Grade:</strong>
                ${escapeHTML(material.grade)}
            </p>

            <p>
                <strong>File:</strong>
                ${escapeHTML(material.file_name)}
            </p>

            <button
                type="button"
                class="btn btn-primary open-material-btn"
                data-id="${escapeHTML(material.id)}">
                Open Material
            </button>
        `;

        materialsContainer.appendChild(card);
    });

    // Attach click events after rendering.
    materialsContainer
        .querySelectorAll(".open-material-btn")
        .forEach(button => {
            button.addEventListener("click", () => {
                openMaterial(button.dataset.id);
            });
        });
}


/* =========================================
   OPEN PRIVATE MATERIAL
========================================= */

async function openMaterial(materialId) {

    const material = currentMaterials.find(
        item => String(item.id) === String(materialId)
    );

    if (!material) {
        showMaterialsMessage("Material not found.", "error");
        return;
    }

    try {

        showMaterialsMessage("Preparing your material...", "info");

        // Create a temporary URL for the private Storage file.
        const { data, error } = await db.storage
            .from("learning-materials")
            .createSignedUrl(material.file_path, 300);

        if (error) {
            throw error;
        }

        if (!data?.signedUrl) {
            throw new Error("Could not create a secure file link.");
        }

        showMaterialsMessage("Material opened successfully.", "success");

        window.open(
            data.signedUrl,
            "_blank",
            "noopener,noreferrer"
        );

    } catch (error) {

        console.error("Opening material failed:", error);

        showMaterialsMessage(
            error.message || "Unable to open this material.",
            "error"
        );
    }
}


/* =========================================
   SEARCH MATERIALS
========================================= */

if (materialSearch) {

    materialSearch.addEventListener("input", () => {

        const searchText = materialSearch.value
            .trim()
            .toLowerCase();

        const filteredMaterials = currentMaterials.filter(material => {

            const title = (material.title || "").toLowerCase();

            const description =
                (material.description || "").toLowerCase();

            const subject =
                (material.subjects?.name || "").toLowerCase();

            return (
                title.includes(searchText) ||
                description.includes(searchText) ||
                subject.includes(searchText)
            );
        });

        displayMaterials(filteredMaterials);
    });
}


/* =========================================
   LOGOUT
========================================= */

if (logoutBtn) {

    logoutBtn.addEventListener("click", async () => {

        const { error } = await db.auth.signOut();

        if (error) {
            showMaterialsMessage(error.message, "error");
            return;
        }

        window.location.href = "login.html";
    });
}


/* =========================================
   INITIALIZE PAGE
========================================= */

async function initializeMaterials() {

    try {

        if (!db) {
            throw new Error("Supabase connection is not available.");
        }

        const { data: { user }, error } = await db.auth.getUser();

        if (error || !user) {
            window.location.href = "login.html";
            return;
        }

        const profile = await loadStudentProfile(user);

        await loadMaterials(profile);

    } catch (error) {

        console.error("Materials page error:", error);

        showMaterialsMessage(
            error.message || "Unable to load learning materials.",
            "error"
        );

        materialsContainer.innerHTML = `
            <div class="card">
                <h3>Unable to Load Materials</h3>
                <p>Please try again later.</p>
            </div>
        `;
    }
}


// Start application.
initializeMaterials();
