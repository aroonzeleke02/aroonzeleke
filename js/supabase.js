
/* =========================================
   DEDU SECONDARY SCHOOL
   SUPABASE CONNECTION
========================================= */

(function () {

    const config = window.DEDU_CONFIG;

    if (!config) {
        console.error("DEDU configuration was not loaded.");
        return;
    }

    if (!window.supabase) {
        console.error("Supabase JavaScript library was not loaded.");
        return;
    }

    if (
        !config.SUPABASE_URL ||
        !config.SUPABASE_PUBLISHABLE_KEY ||
        config.SUPABASE_URL.includes("YOUR_") ||
        config.SUPABASE_PUBLISHABLE_KEY.includes("YOUR_")
    ) {
        console.error("Invalid Supabase configuration.");
        return;
    }

    try {

        window.deduSupabase = window.supabase.createClient(
            config.SUPABASE_URL,
            config.SUPABASE_PUBLISHABLE_KEY,
            {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: true
                }
            }
        );

        console.log(
            "DEDU Supabase connection initialized successfully."
        );

    } catch (error) {

        console.error(
            "Supabase initialization failed:",
            error.message
        );

    }

})();
