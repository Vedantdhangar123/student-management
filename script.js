(() => {
  const $ = (id) => document.getElementById(id);
  const DEFAULT_COURSES = ["B.Tech CSE", "B.Com", "BBA", "B.Sc Physics", "BCA", "MBA", "M.Tech AI"];

  // Paste your deployed Google Apps Script Web App URL here (must end in /exec).
  const API_URL = "https://script.google.com/macros/s/AKfycbwNw_rHaPg9OPpKV0cgCUT1pCjf_ZB-SmOdIS2nFm8BtDjl8wsoh52nvfuJJuZO0OVb/exec";
  let jsonpCounter = 0;

  function fetchStudentsFromSheets() {
    return new Promise((resolve, reject) => {
      const callbackName = "studentSheetsCallback" + (++jsonpCounter);
      const script = document.createElement("script");
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error("Google Sheets request timed out. Check the Web App URL and deployment access."));
      }, 20000);

      function cleanup() {
        clearTimeout(timeout);
        delete window[callbackName];
        script.remove();
      }

      window[callbackName] = (data) => {
        cleanup();
        if (!Array.isArray(data)) reject(new Error("Unexpected response from Google Sheets."));
        else resolve(data);
      };

      script.onerror = () => {
        cleanup();
        reject(new Error("Could not load data from Google Sheets."));
      };

      script.src = API_URL + "?callback=" + encodeURIComponent(callbackName) + "&_=" + Date.now();
      document.head.appendChild(script);
    });
  }

  // no-cors is used because Apps Script ContentService does not provide a
  // configurable CORS response. The response is opaque, so reload data after writing.
  async function writeToSheets(payload) {
    if (!API_URL.startsWith("https://script.google.com/macros/s/") || !API_URL.endsWith("/exec")) {
      throw new Error("Paste your deployed Apps Script Web App URL into API_URL first.");
    }
    await fetch(API_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
  }

  let students = [];          // [{docId, sid, name, email, course, phone, createdAt}]
  let col = null;             // db collection or null (local mode)
  let mode = "loading";       // loading | db | local
  let sort = { key: "sid", dir: "asc" };
  let editing = null;         // docId being edited
  let confirmId = null;       // docId awaiting delete confirm
  let canWrite = true;

  const pad = (n) => String(n).padStart(4, "0");
  const fmtId = (n) => "STU-" + pad(n);
  const fmtDate = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return "—";
    return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  };
  const nextSid = () => students.reduce((m, s) => Math.max(m, s.sid || 0), 0) + 1;

  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2400);
  }
  function banner(msg, warn) {
    const b = $("banner");
    if (!msg) { b.hidden = true; return; }
    b.textContent = msg; b.className = "banner" + (warn ? " warn" : ""); b.hidden = false;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const ICON_EDIT = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10.5 2.5l3 3L6 13H3v-3l7.5-7.5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const ICON_DEL = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function visible() {
    const q = $("q").value.trim().toLowerCase();
    const cf = $("courseFilter").value;
    let list = students.filter((s) => {
      if (cf && s.course !== cf) return false;
      if (!q) return true;
      return [fmtId(s.sid), s.name, s.email, s.phone, s.course].some((v) => String(v || "").toLowerCase().includes(q));
    });
    const k = sort.key, m = sort.dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      let x = a[k], y = b[k];
      if (k === "sid") return (x - y) * m;
      return String(x || "").localeCompare(String(y || ""), undefined, { sensitivity: "base", numeric: true }) * m;
    });
    return list;
  }

  function render() {
    // stats
    $("statTotal").textContent = students.length;
    const courses = [...new Set(students.map((s) => s.course).filter(Boolean))].sort();
    $("statCourses").textContent = courses.length;
    const now = new Date();
    $("statMonth").textContent = students.filter((s) => { const d = new Date(s.createdAt); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;

    // course filter + datalist
    const cf = $("courseFilter"), cur = cf.value;
    cf.replaceChildren(new Option("All courses", ""));
    courses.forEach((c) => cf.add(new Option(c, c)));
    cf.value = courses.includes(cur) ? cur : "";
    const dl = $("courseList");
    dl.replaceChildren();
    [...new Set([...courses, ...DEFAULT_COURSES])].forEach((c) => { const o = document.createElement("option"); o.value = c; dl.appendChild(o); });

    // headers
    document.querySelectorAll("th[data-key]").forEach((th) => {
      const on = th.dataset.key === sort.key;
      if (on) th.setAttribute("aria-sort", sort.dir === "asc" ? "ascending" : "descending"); else th.removeAttribute("aria-sort");
      th.querySelector(".arrow").textContent = on && sort.dir === "desc" ? "▼" : "▲";
    });

    // rows
    const tbody = $("rows");
    tbody.replaceChildren();
    const list = visible();
    for (const s of list) {
      if (confirmId === s.docId) {
        const tr = el("tr", "confirm-row");
        const td = el("td"); td.colSpan = 7;
        const box = el("div", "confirm-inline");
        const msg = el("span"); msg.append("Delete ", Object.assign(el("strong"), { textContent: s.name }), " (" + fmtId(s.sid) + ")? This can't be undone.");
        const no = el("button", "btn", "Keep"); no.type = "button"; no.onclick = () => { confirmId = null; render(); };
        const yes = el("button", "btn danger", "Delete"); yes.type = "button"; yes.onclick = () => removeStudent(s);
        box.append(msg, no, yes); td.append(box); tr.append(td); tbody.append(tr);
        setTimeout(() => no.focus(), 0);
        continue;
      }
      const tr = el("tr");
      tr.append(
        Object.assign(el("td", "c-id"), {}).appendChild(el("span", "mono id", fmtId(s.sid))).parentNode,
        el("td", "c-name name", s.name),
        el("td", "c-email email", s.email),
        (() => { const td = el("td", "c-course"); td.append(el("span", "course", s.course)); return td; })(),
        el("td", "c-phone mono", s.phone),
        el("td", "c-date mono date", fmtDate(s.createdAt)),
        (() => {
          const td = el("td", "c-actions"); const box = el("div", "actions");
          const e = el("button", "icon-btn"); e.type = "button"; e.innerHTML = ICON_EDIT; e.title = "Edit"; e.setAttribute("aria-label", "Edit " + s.name);
          e.onclick = () => openForm(s);
          const d = el("button", "icon-btn del"); d.type = "button"; d.innerHTML = ICON_DEL; d.title = "Delete"; d.setAttribute("aria-label", "Delete " + s.name);
          d.onclick = () => { confirmId = s.docId; render(); };
          e.disabled = d.disabled = !canWrite;
          box.append(e, d); td.append(box); return td;
        })()
      );
      tbody.append(tr);
    }

    // empty states
    const empty = $("empty");
    if (mode === "loading") {
      empty.replaceChildren(el("p", null, "Loading students…")); empty.hidden = false;
    } else if (!students.length) {
      const btn = el("button", "btn primary", "Add your first student"); btn.type = "button"; btn.onclick = () => openForm(null);
      empty.replaceChildren(el("h2", null, "No students yet"), el("p", null, "Each student you add gets an ID like STU-0001 and a timestamp."), btn);
      btn.disabled = !canWrite;
      empty.hidden = false;
    } else if (!list.length) {
      empty.replaceChildren(el("p", null, "No students match your search."));
      empty.hidden = false;
    } else empty.hidden = true;

    $("footNote").textContent = mode === "loading" ? "Loading students…" :
      `Showing ${list.length} of ${students.length} student${students.length === 1 ? "" : "s"}.` +
      (mode === "local" ? " Saved in this browser." : "");
  }

  // ---------- form ----------
  const F = { name: $("f-name"), email: $("f-email"), course: $("f-course"), phone: $("f-phone") };
  let lastFocus = null;

  function openForm(s) {
    if (!canWrite) return;
    lastFocus = document.activeElement;
    editing = s ? s.docId : null;
    $("formTitle").textContent = s ? "Edit " + fmtId(s.sid) : "Add student";
    $("saveBtn").textContent = s ? "Save changes" : "Save student";
    for (const k in F) { F[k].value = s ? s[k] || "" : ""; setErr(k, ""); }
    $("overlay").hidden = false;
    setTimeout(() => F.name.focus(), 0);
  }
  function closeForm() {
    $("overlay").hidden = true; editing = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function setErr(k, msg) {
    $("e-" + k).textContent = msg;
    F[k].setAttribute("aria-invalid", msg ? "true" : "false");
  }
  function validate() {
    const v = { name: F.name.value.trim().replace(/\s+/g, " "), email: F.email.value.trim().toLowerCase(), course: F.course.value.trim(), phone: F.phone.value.trim() };
    let ok = true;
    const req = (k, msg) => { if (!v[k]) { setErr(k, msg); ok = false; return false; } setErr(k, ""); return true; };
    req("name", "Enter the student's name.");
    if (req("email", "Enter an email address.")) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) { setErr("email", "That email doesn't look right. Use a format like name@example.com."); ok = false; }
      else if (students.some((s) => s.email.toLowerCase() === v.email && s.docId !== editing)) { setErr("email", "Another student already uses this email."); ok = false; }
    }
    req("course", "Enter or pick a course.");
    if (req("phone", "Enter a phone number.")) {
      const digits = v.phone.replace(/\D/g, "");
      if (!/^[+\d][\d\s()-]*$/.test(v.phone) || digits.length < 7 || digits.length > 15) { setErr("phone", "Use 7–15 digits. Spaces, dashes and a leading + are fine."); ok = false; }
    }
    if (!ok) { const first = Object.keys(F).find((k) => F[k].getAttribute("aria-invalid") === "true"); if (first) F[first].focus(); }
    return ok ? v : null;
  }

  $("form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const v = validate();
    if (!v) return;

    const btn = $("saveBtn");
    const wasEditing = Boolean(editing);
    const editingId = editing;
    btn.disabled = true;

    try {
      if (wasEditing) {
        await writeToSheets({
          action: "update",
          student: { docId: editingId, ...v }
        });
      } else {
        await writeToSheets({ action: "add", student: v });
      }

      students = await fetchStudentsFromSheets();
      closeForm();
      render();
      toast(wasEditing ? "Student updated!" : "Student added!");
    } catch (e) {
      console.error(e);
      toast(e.message || "Couldn't save. Check your connection and try again.");
    } finally {
      btn.disabled = false;
    }
  });

  async function removeStudent(s) {
    try {
      await writeToSheets({ action: "delete", docId: s.docId });
      students = await fetchStudentsFromSheets();
      confirmId = null;
      render();
      toast("Deleted " + fmtId(s.sid));
    } catch (e) {
      console.error(e);
      confirmId = null;
      render();
      toast(e.message || "Couldn't delete student. Check your connection and try again.");
    }
  }



  $("addBtn").onclick = () => openForm(null);
  $("cancelBtn").onclick = closeForm;
  $("overlay").addEventListener("mousedown", (e) => { if (e.target === e.currentTarget) closeForm(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("overlay").hidden) closeForm(); });
  $("q").addEventListener("input", render);
  $("courseFilter").addEventListener("change", render);
  document.querySelectorAll("th[data-key] button").forEach((b) => b.addEventListener("click", () => {
    const k = b.parentElement.dataset.key;
    sort = sort.key === k ? { key: k, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "createdAt" ? "desc" : "asc" };
    render();
  }));

  // ---------- data (loaded from Google Sheets) ----------
  mode = "loading";
  canWrite = true;
  render();

  fetchStudentsFromSheets()
    .then((data) => {
      students = data;
      mode = "db";
      render();
      banner("Connected to Google Sheets.", false);
    })
    .catch((error) => {
      console.error(error);
      students = [];
      mode = "error";
      canWrite = false;
      $("addBtn").disabled = true;
      render();
      banner("Could not connect to Google Sheets. Check API_URL, Apps Script deployment and access settings. " + error.message, true);
    });
})();
