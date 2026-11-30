/* Project AI: sign-in, paywall and referrals. Settings live in pj-config.js. SQL lives in pj-referrals.sql. */
(function () {
  "use strict";
  var C = window.PJ_CONFIG || {}, RK = "pj_ref";
  var sb = window.supabase && C.supabaseUrl
    ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { lock: async function (n, t, f) { return await f(); } } })
    : null;
  var S = { user: null, paid: false, plan: "", until: null };

  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var naira = function (n) { return "₦" + Number(n).toLocaleString("en-US"); };
  var fmtD = function (d) { try { return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; } };
  var myCode = function () { return S.user ? String(S.user.id).replace(/-/g, "").slice(0, 8).toUpperCase() : ""; };
  var stored = function () { try { return localStorage.getItem(RK) || ""; } catch (e) { return ""; } };
  var unstore = function () { try { localStorage.removeItem(RK); } catch (e) {} };

  /* ---------- 1. someone opens a referral link: remember the code, count the click ---------- */
  try {
    var r0 = new URLSearchParams(location.search).get("ref");
    if (r0 && /^[A-Za-z0-9]{4,12}$/.test(r0)) {
      var c0 = r0.toUpperCase();
      localStorage.setItem(RK, c0);
      if (!sessionStorage.getItem("pj_ref_click")) {
        sessionStorage.setItem("pj_ref_click", "1");
        if (sb) sb.from("referral_clicks").insert({ code: c0 }).then(function () {}, function () {});
      }
    }
  } catch (e) {}

  /* ---------- small modal helper ---------- */
  var cur = null;
  function open(html, onClose) {
    close();
    var el = document.createElement("div");
    el.className = "acO";
    el.innerHTML = '<div class="acM" role="dialog" aria-modal="true"><button class="acX" type="button" aria-label="Close">✕</button><div class="acC">' + html + "</div></div>";
    document.body.appendChild(el);
    cur = { el: el, onClose: onClose };
    el.addEventListener("mousedown", function (e) { if (e.target === el) close(); });
    el.querySelector(".acX").onclick = function () { close(); };
    return el;
  }
  function close() {
    if (!cur) return;
    var c = cur; cur = null; c.el.remove();
    if (c.onClose) c.onClose();
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  function flash(msg) {
    var f = document.createElement("div"); f.className = "acFl"; f.textContent = msg; document.body.appendChild(f);
    setTimeout(function () { f.classList.add("out"); setTimeout(function () { f.remove(); }, 300); }, 3600);
  }
  var say = function (el, msg, ok) { var m = el.querySelector(".acMsg"); if (m) { m.textContent = msg || ""; m.className = "acMsg" + (ok ? " ok" : ""); } };
  var val = function (el, id) { var i = el.querySelector("#" + id); return i ? i.value.trim() : ""; };
  function friendly(e) {
    var m = (e && e.message) || "Something went wrong. Try again.";
    if (/invalid login/i.test(m)) return "Email or password is not right.";
    if (/not confirmed/i.test(m)) return "Confirm your email first. Check your inbox for the link.";
    if (/already registered|already been registered/i.test(m)) return "That email already has an account. Sign in instead.";
    if (/rate limit|too many/i.test(m)) return "Too many attempts. Wait a minute and try again.";
    return m;
  }

  /* ---------- session, paid status, referral tracking ---------- */
  async function refreshPaid() {
    var was = S.paid;
    if (!sb || !S.user) { S.paid = false; return false; }
    try {
      var r = await sb.from("pj_access").select("plan,expires_at").eq("user_id", S.user.id).maybeSingle();
      var d = r.data;
      S.paid = !!(d && new Date(d.expires_at) > new Date());
      S.plan = d ? d.plan : ""; S.until = d ? d.expires_at : null;
    } catch (e) { S.paid = false; }
    if (S.paid && !was) document.dispatchEvent(new Event("pj-access"));
    return S.paid;
  }
  var tracking = false;
  async function track() {
    var c = stored();
    if (!sb || !S.user || !c || tracking) return;
    if (c === myCode()) { unstore(); return; }
    tracking = true;
    try {
      /* the database sets status and reward and rejects self-referrals and unknown codes; the first referrer wins */
      var r = await sb.from("referrals").insert({ referrer_code: c, referee_id: S.user.id });
      if (!r.error || ["23505", "P0001"].indexOf(r.error.code) >= 0) unstore();
    } catch (e) {}
    tracking = false;
  }
  if (sb) {
    sb.auth.getSession().then(function (x) {
      S.user = x.data.session ? x.data.session.user : null;
      if (S.user) { refreshPaid(); track(); }
    });
    sb.auth.onAuthStateChange(function (ev, ses) {
      S.user = ses ? ses.user : null;
      if (ev === "PASSWORD_RECOVERY") setTimeout(recoverBox, 0);
      setTimeout(function () { if (S.user) { refreshPaid(); track(); } else S.paid = false; }, 0);
    });
  }

  /* ---------- sign in / create account ---------- */
  function authBox(first) {
    return new Promise(function (res) {
      var mode = first || "in", done = false;
      var fin = function (t) { if (done) return; done = true; res(t); };
      var el = open("", function () { fin(null); });
      function draw(msg, ok, keepEmail) {
        var up = mode === "up", em = keepEmail || "";
        el.querySelector(".acC").innerHTML =
          "<h3>" + (up ? "Create your account" : "Sign in") + "</h3>" +
          '<p class="acS">' + (up ? "One account works on Project AI and NUASA Library." : "Sign in to write your project and track your referrals.") + "</p>" +
          '<form id="acF" novalidate>' +
          (up ? '<label class="acL">Full name<input class="acI" id="acN" autocomplete="name"></label>' : "") +
          '<label class="acL">Email<input class="acI" id="acE" type="email" autocomplete="email" value="' + esc(em) + '"></label>' +
          '<label class="acL">Password<input class="acI" id="acP" type="password" autocomplete="' + (up ? "new-password" : "current-password") + '"></label>' +
          '<p class="acMsg" role="status"></p>' +
          '<button class="acB p" id="acGo" type="submit">' + (up ? "Create account" : "Sign in") + "</button></form>" +
          '<div class="acRow">' + (up ? "" : '<button class="acA" id="acFg" type="button">Forgot password?</button>') +
          '<button class="acA" id="acSw" type="button">' + (up ? "I already have an account" : "Create an account") + "</button></div>";
        say(el, msg, ok);
        el.querySelector("#acSw").onclick = function () { var e2 = val(el, "acE"); mode = up ? "in" : "up"; draw("", 0, e2); };
        var fg = el.querySelector("#acFg");
        if (fg) fg.onclick = async function () {
          var e2 = val(el, "acE");
          if (!/^\S+@\S+\.\S+$/.test(e2)) return say(el, "Type your email above first.");
          if (!sb) return say(el, "Sign-in is unavailable right now. Refresh and try again.");
          var r = await sb.auth.resetPasswordForEmail(e2, { redirectTo: location.origin + "/" });
          say(el, r.error ? friendly(r.error) : "Password reset link sent. Check your email.", !r.error);
        };
        el.querySelector("#acF").onsubmit = async function (ev) {
          ev.preventDefault();
          var email = val(el, "acE"), pw = el.querySelector("#acP").value, name = val(el, "acN");
          if (!sb) return say(el, "Sign-in is unavailable right now. Check your connection and refresh.");
          if (!/^\S+@\S+\.\S+$/.test(email)) return say(el, "Enter a valid email address.");
          if (pw.length < 6) return say(el, "Password must be at least 6 characters.");
          if (up && name.length < 2) return say(el, "Enter your full name.");
          var go = el.querySelector("#acGo"); go.disabled = true; say(el, "");
          try {
            if (up) {
              var r = await sb.auth.signUp({ email: email, password: pw, options: { data: { full_name: name }, emailRedirectTo: location.origin + "/" } });
              if (r.error) throw r.error;
              if (r.data.session) { fin(r.data.session.access_token); close(); return; }
              mode = "in"; draw("Account created. Check your email for a confirmation link, then sign in.", 1, email); return;
            }
            var r2 = await sb.auth.signInWithPassword({ email: email, password: pw });
            if (r2.error) throw r2.error;
            fin(r2.data.session.access_token); close();
          } catch (e) { go.disabled = false; say(el, friendly(e)); }
        };
      }
      draw();
    });
  }

  function recoverBox() {
    var el = open('<h3>Set a new password</h3><p class="acS">Choose a password you will remember.</p><form id="acF" novalidate><label class="acL">New password<input class="acI" id="acP" type="password" autocomplete="new-password"></label><p class="acMsg" role="status"></p><button class="acB p" type="submit">Save password</button></form>');
    el.querySelector("#acF").onsubmit = async function (ev) {
      ev.preventDefault();
      var pw = el.querySelector("#acP").value;
      if (pw.length < 6) return say(el, "Password must be at least 6 characters.");
      var r = await sb.auth.updateUser({ password: pw });
      if (r.error) return say(el, friendly(r.error));
      close(); flash("Password updated.");
    };
  }

  /* the app asks for this before every AI call; null means the person did not sign in */
  async function token() {
    if (!sb) { flash("Sign-in is unavailable right now. Refresh the page."); return null; }
    var x = await sb.auth.getSession();
    if (x.data.session) return x.data.session.access_token;
    return await authBox("in");
  }

  /* ---------- paywall: bank transfer, confirmed by the admin ---------- */
  async function payBox() {
    if (!S.user) { var t = await token(); if (!t) return; }
    await refreshPaid();
    if (S.paid) {
      var e0 = open('<h3>You have full access</h3><p class="acS">Plan: ' + esc(S.plan) + ". Active until " + fmtD(S.until) + '.</p><button class="acB s" type="button" id="acOk">Close</button>');
      e0.querySelector("#acOk").onclick = function () { close(); };
      return;
    }
    var plans = C.plans || [], sel = "semester", bank = C.bank || {};
    var last = null;
    try { var q = await sb.from("pj_payments").select("status,plan,created_at").eq("user_id", S.user.id).order("created_at", { ascending: false }).limit(1); last = q.data && q.data[0]; } catch (e) {}
    var el = open("");
    var planOf = function (id) { return plans.filter(function (p) { return p.id === id; })[0] || plans[0] || { id: id, price: 0, name: id }; };
    function pending() {
      var wa = C.whatsapp ? '<a class="acB s" target="_blank" rel="noopener" href="https://wa.me/' + esc(C.whatsapp) + "?text=" + encodeURIComponent("Hello, I have paid for Project AI (" + planOf(sel).name + "). My email is " + (S.user.email || "")) + '">Send receipt on WhatsApp</a>' : "";
      el.querySelector(".acC").innerHTML = '<h3>Payment pending</h3><p class="acS">Thanks! We are confirming your transfer. This usually takes about 5 minutes. Your full draft unlocks on this account as soon as it is confirmed.</p><p class="acMsg" role="status"></p>' +
        '<button class="acB p" type="button" id="acCk">Check my status</button>' + wa + '<button class="acA" type="button" id="acBk">Back to plans</button>';
      el.querySelector("#acBk").onclick = plansView;
      el.querySelector("#acCk").onclick = async function () {
        say(el, "Checking…");
        if (await refreshPaid()) { close(); flash("Unlocked. Your full draft is ready to continue."); }
        else say(el, "Not confirmed yet. Try again in a few minutes.");
      };
    }
    function plansView() {
      var p = planOf(sel), ref = stored();
      el.querySelector(".acC").innerHTML = "<h3>Unlock the full draft</h3>" +
        '<p class="acS">Free: the study plan, cover pages and Chapter 1. Paid: every chapter, abstract, references and the Word file.</p>' +
        '<div class="acPlans">' + plans.map(function (x) { return '<button type="button" class="acPl' + (x.id === sel ? " on" : "") + '" data-pl="' + esc(x.id) + '"><b>' + esc(x.name) + "</b><span>" + naira(x.price) + "</span><i>" + esc(x.note) + "</i></button>"; }).join("") + "</div>" +
        '<div class="acBank"><div><span>Bank</span><b>' + esc(bank.name) + '</b></div><div><span>Account number</span><b>' + esc(bank.no) + '</b></div><div><span>Account name</span><b>' + esc(bank.holder) + '</b></div><div><span>Amount</span><b>' + naira(p.price) + "</b></div></div>" +
        '<p class="acS">Put <b>' + esc(S.user.email || "") + "</b> in the transfer remark so we can find your payment.</p>" +
        (ref ? '<p class="acS">Referral code <b>' + esc(ref) + "</b> applied to your account.</p>" : "") +
        '<p class="acMsg" role="status"></p><button class="acB s" type="button" id="acCp">Copy account number</button><button class="acB p" type="button" id="acPd">I have paid ' + naira(p.price) + '</button><button class="acA" type="button" id="acHv">I already paid, check my status</button>';
      el.querySelectorAll("[data-pl]").forEach(function (b) { b.onclick = function () { sel = b.dataset.pl; plansView(); }; });
      el.querySelector("#acCp").onclick = function () {
        try { navigator.clipboard.writeText(bank.no).then(function () { say(el, "Account number copied.", 1); }, function () { say(el, "Select the number and copy it."); }); } catch (e) { say(el, "Select the number and copy it."); }
      };
      el.querySelector("#acHv").onclick = pending;
      el.querySelector("#acPd").onclick = async function () {
        var btn = this; btn.disabled = true;
        try {
          var r = await sb.from("pj_payments").insert({ user_id: S.user.id, email: S.user.email, plan: sel, amount: p.price, note: ref ? "ref " + ref : null });
          if (r.error) throw r.error;
          pending();
        } catch (e) { btn.disabled = false; say(el, "Could not record your payment. Check your connection and try again."); }
      };
    }
    if (last && last.status === "submitted") { sel = last.plan || sel; pending(); } else plansView();
  }

  /* ---------- referrer panel: link, share, who has paid, payout details ---------- */
  async function referBox() {
    if (!S.user) { var t = await token(); if (!t) return; }
    var code = myCode(), link = location.origin + "/?ref=" + code, payout = "", rows = [], ok = !!sb;
    if (sb) {
      try {
        var a = await sb.from("referral_codes").upsert({ code: code, user_id: S.user.id, name: (S.user.user_metadata && S.user.user_metadata.full_name) || "", email: S.user.email || "" }, { onConflict: "user_id", ignoreDuplicates: true });
        if (a.error) ok = false;
        var b = await sb.from("referral_codes").select("payout").eq("user_id", S.user.id).maybeSingle();
        payout = (b.data && b.data.payout) || "";
        var c = await sb.from("referrals").select("status,reward,created_at").eq("referrer_code", code).order("created_at", { ascending: false });
        if (c.error) ok = false; else rows = c.data || [];
      } catch (e) { ok = false; }
    }
    var sum = function (s) { return rows.filter(function (r) { return r.status === s; }).reduce(function (n, r) { return n + (r.reward || 0); }, 0); };
    var cnt = function (s) { return rows.filter(function (r) { return r.status === s; }).length; };
    var label = { pending: "Signed up, not paid yet", confirmed: "Paid. Reward on its way", paid: "Reward paid to you" };
    var stats = ok
      ? '<div class="acSt"><div><span>Friends referred</span><b>' + rows.length + "</b></div><div><span>Waiting to pay</span><b>" + cnt("pending") + "</b></div><div><span>Reward to receive</span><b>" + naira(sum("confirmed")) + "</b></div><div><span>Already paid to you</span><b>" + naira(sum("paid")) + "</b></div></div>" +
        (rows.length ? '<ul class="acLs">' + rows.slice(0, 12).map(function (r, i) { return "<li><span>Friend " + (rows.length - i) + " · " + fmtD(r.created_at) + '</span><b class="' + esc(r.status) + '">' + esc(label[r.status] || r.status) + "</b></li>"; }).join("") + "</ul>" : "")
      : '<p class="acMsg">Referral tracking is not available right now. Please try again later.</p>';
    var el = open("<h3>Refer and earn " + naira(C.refReward || 10000) + "</h3>" +
      '<p class="acS">When a friend signs up through your link and pays for the semester plan, you get ' + naira(C.refReward || 10000) + " of it. Shorter plans earn a smaller share.</p>" +
      '<div class="acBank"><div><span>Your code</span><b>' + esc(code) + '</b></div></div><input class="acI" id="rfL" readonly value="' + esc(link) + '">' +
      '<button class="acB p" type="button" id="rfC">Copy link</button>' +
      '<a class="acB s" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent("Write your final year project with Project AI: " + link) + '">Share on WhatsApp</a>' +
      stats +
      '<label class="acL">Where should we send your reward?<input class="acI" id="rfP" placeholder="Bank, account number, account name" value="' + esc(payout) + '"></label>' +
      '<p class="acMsg" role="status"></p><button class="acB s" type="button" id="rfS">Save payout details</button>' +
      '<p class="acS">Your friend must sign in and pay after opening your link. You cannot refer yourself.</p>');
    el.querySelector("#rfC").onclick = function () {
      try { navigator.clipboard.writeText(link).then(function () { say(el, "Link copied.", 1); }, function () { el.querySelector("#rfL").select(); say(el, "Select the link and copy it."); }); } catch (e) { el.querySelector("#rfL").select(); say(el, "Select the link and copy it."); }
    };
    el.querySelector("#rfS").onclick = async function () {
      var v = val(el, "rfP");
      if (!sb) return say(el, "Could not save right now.");
      var r = await sb.from("referral_codes").update({ payout: v }).eq("user_id", S.user.id);
      say(el, r.error ? "Could not save. Try again." : "Payout details saved.", !r.error);
    };
  }

  async function accountBox() {
    if (!S.user) { var t = await token(); if (!t) return; }
    await refreshPaid();
    var el = open("<h3>Your account</h3>" +
      '<div class="acBank"><div><span>Signed in as</span><b>' + esc(S.user.email || "") + "</b></div><div><span>Plan</span><b>" + (S.paid ? "Full access until " + fmtD(S.until) : "Free: study plan and Chapter 1") + "</b></div></div>" +
      '<button class="acB p" type="button" id="acU">' + (S.paid ? "Plan details" : "Unlock the full draft") + '</button><button class="acB s" type="button" id="acR">Refer and earn</button><button class="acA" type="button" id="acO">Sign out</button>');
    el.querySelector("#acU").onclick = function () { close(); payBox(); };
    el.querySelector("#acR").onclick = function () { close(); referBox(); };
    el.querySelector("#acO").onclick = async function () { try { await sb.auth.signOut(); } catch (e) {} S.user = null; S.paid = false; close(); flash("Signed out."); };
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-acct]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var a = b.dataset.acct;
    if (a === "refer") referBox(); else if (a === "pay") payBox(); else accountBox();
  }, true);

  window.PJAcct = { token: token, paid: function () { return S.paid; }, openPay: payBox, openRefer: referBox, openAccount: accountBox, refresh: refreshPaid };
})();
