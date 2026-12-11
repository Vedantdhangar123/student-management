const SPREADSHEET_ID = "1uM59r_VoEOqHXqtaBxor3noe29d_py52aE7A1v8N39g";
const SHEET_NAME = "Students";

function getStudentSheet_() {
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet tab "Students" was not found.');
  return sheet;
}

function getStudents_() {
  const rows = getStudentSheet_().getDataRange().getValues();
  return rows.slice(1).filter(row => row[0]).map(row => ({
    docId: String(row[0]),
    sid: Number(row[1]),
    name: String(row[2] || ""),
    email: String(row[3] || ""),
    course: String(row[4] || ""),
    phone: String(row[5] || ""),
    createdAt: row[6] ? new Date(row[6]).toISOString() : ""
  }));
}

// Read endpoint. JSONP allows the GitHub Pages website to read the sheet.
function doGet(e) {
  const callback = e && e.parameter ? e.parameter.callback : "";
  const data = JSON.stringify(getStudents_());

  if (callback && /^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)*$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + "(" + data + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return ContentService
    .createTextOutput(data)
    .setMimeType(ContentService.MimeType.JSON);
}

// Write endpoint. The browser sends JSON as text/plain to avoid a CORS preflight.
function doPost(e) {
  const payload = JSON.parse(e.postData.contents || "{}");
  const sheet = getStudentSheet_();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const values = sheet.getDataRange().getValues();

    if (payload.action === "add") {
      const student = payload.student || {};
      validateStudent_(student);
      const duplicate = values.slice(1).some(row => String(row[3]).toLowerCase() === student.email.toLowerCase());
      if (duplicate) throw new Error("A student with this email already exists.");
      const nextSid = values.slice(1).reduce((max, row) => Math.max(max, Number(row[1]) || 0), 0) + 1;
      sheet.appendRow([
        Utilities.getUuid(), nextSid,
        safeCell_(student.name), safeCell_(student.email),
        safeCell_(student.course), safeCell_(student.phone), new Date()
      ]);

    } else if (payload.action === "update") {
      const student = payload.student || {};
      validateStudent_(student);
      const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0]) === String(student.docId));
      if (rowIndex < 1) throw new Error("Student not found.");
      const duplicate = values.some((row, index) => index > 0 && index !== rowIndex && String(row[3]).toLowerCase() === student.email.toLowerCase());
      if (duplicate) throw new Error("A student with this email already exists.");
      sheet.getRange(rowIndex + 1, 3, 1, 4).setValues([[
        safeCell_(student.name), safeCell_(student.email),
        safeCell_(student.course), safeCell_(student.phone)
      ]]);

    } else if (payload.action === "delete") {
      const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0]) === String(payload.docId));
      if (rowIndex < 1) throw new Error("Student not found.");
      sheet.deleteRow(rowIndex + 1);

    } else {
      throw new Error("Unknown action.");
    }

    return ContentService
      .createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function validateStudent_(student) {
  ["name", "email", "course", "phone"].forEach(key => {
    if (!student[key] || !String(student[key]).trim()) {
      throw new Error("Missing required field: " + key);
    }
  });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(student.email))) {
    throw new Error("Invalid email address.");
  }
}

// Prevent user-entered text beginning with =, +, - or @ from being treated as a formula.
function safeCell_(value) {
  const text = String(value == null ? "" : value).trim();
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}
