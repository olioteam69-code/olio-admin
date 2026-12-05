// Early access form: sends the sign-up to Supabase (public.early_access_join). The key below is the project's
// publishable key, which is meant to be public; the function can only add a sign-up, never read the list.
(function () {
  const URL = "https://sjfuuqbcgivbvtpvwgvs.supabase.co/rest/v1/rpc/early_access_join";
  const KEY = "sb_publishable_NqGCmIyu5865H8dTdmfz2g__8hiY1Rl";

  document.querySelectorAll("form.join").forEach((form) => {
    const status = form.querySelector(".status");
    const btn = form.querySelector("button[type=submit]");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      if (f.get("website")) return; // a bot filled the hidden field
      const email = String(f.get("email") || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        status.textContent = "Please check your email address.";
        form.querySelector("[name=email]").focus();
        return;
      }
      if (!f.get("android")) {
        status.textContent = "The closed test is on Android only for now. Tick the box if you use an Android phone.";
        return;
      }
      if (!f.get("consent")) {
        status.textContent = "Please tick the last box so we can email you the invite.";
        return;
      }
      btn.disabled = true;
      status.textContent = "Sending…";
      try {
        const res = await fetch(URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: KEY, Authorization: "Bearer " + KEY },
          body: JSON.stringify({
            p_email: email,
            p_name: String(f.get("name") || "").trim() || null,
            p_university: String(f.get("university") || "").trim() || null,
            p_year: f.get("year") || null,
            p_android: true,
            p_source: form.dataset.source || "website",
          }),
        });
        if (!res.ok) throw new Error(String(res.status));
        form.innerHTML = `<div class="done" role="status">
            <img src="/assets/wizard-speaking.png" alt="">
            <h3>You're on the list.</h3>
            <p class="mute">We'll email <b>${email.replace(/[<>&"]/g, "")}</b> when your spot in the closed test opens, with a link to join on Google Play.</p>
          </div>`;
      } catch (err) {
        btn.disabled = false;
        status.textContent = "That didn't go through. Check your internet and try again, or email olioteam69@gmail.com.";
      }
    });
  });
})();
