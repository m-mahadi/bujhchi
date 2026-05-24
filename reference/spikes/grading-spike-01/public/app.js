const materialsForm = document.querySelector("#materials-form");
const gradeForm = document.querySelector("#grade-form");
const materialsButton = document.querySelector("#materials-button");
const submitButton = document.querySelector("#submit-button");
const loadedPanel = document.querySelector("#loaded-panel");
const gradePanel = document.querySelector("#grade-panel");
const statusPanel = document.querySelector("#status-panel");
const statusText = document.querySelector("#status-text");
const resultPanel = document.querySelector("#result-panel");
const rawPanel = document.querySelector("#raw-panel");

let sessionId = null;

materialsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  materialsButton.disabled = true;
  showStatus("Loading the question paper and mark scheme…");

  try {
    const response = await fetch("/api/materials", {
      method: "POST",
      body: new FormData(materialsForm),
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error ?? "Could not load paper set.");
    }

    sessionId = payload.sessionId;
    loadedPanel.classList.remove("hidden");
    gradePanel.classList.remove("hidden");
    document.querySelector("#loaded-title").textContent = "Ready for question-by-question grading";
    document.querySelector("#loaded-meta").textContent = [
      payload.materials.questionPaperName,
      payload.materials.markSchemeName,
      payload.materials.board,
      payload.materials.subject,
    ]
      .filter(Boolean)
      .join(" · ");
    showStatus("Paper set loaded. Choose one question and upload only that answer's image(s).");
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    materialsButton.disabled = false;
  }
});

gradeForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!sessionId) {
    showStatus("Load the question paper and mark scheme first.", true);
    return;
  }

  const formData = new FormData(gradeForm);
  formData.append("sessionId", sessionId);

  const totalBytes = Array.from(formData.getAll("answerImages"))
    .map((file) => file.size ?? 0)
    .reduce((sum, size) => sum + size, 0);

  if (totalBytes > 18 * 1024 * 1024) {
    showStatus("Answer image uploads are above the current spike limit of about 18 MB.", true);
    return;
  }

  submitButton.disabled = true;
  resultPanel.classList.add("hidden");
  rawPanel.classList.add("hidden");
  showStatus("Sending this question's answer image(s) to Gemini and grading…");

  try {
    const response = await fetch("/api/grade", {
      method: "POST",
      body: formData,
    });

    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error ?? "Grading request failed.");
    }

    renderResult(payload.result);
    document.querySelector("#raw-json").textContent = JSON.stringify(payload.result, null, 2);
    rawPanel.classList.remove("hidden");
    showStatus("Grading complete. You can now grade another question from the same paper set.");
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

function showStatus(message, isError = false) {
  statusPanel.classList.remove("hidden");
  statusText.textContent = message;
  statusText.style.color = isError ? "#8c2f39" : "";
}

function renderResult(result) {
  resultPanel.classList.remove("hidden");
  document.querySelector("#score-line").textContent =
    result.marks_awarded == null || result.max_marks == null
      ? "No score available"
      : `${result.marks_awarded} / ${result.max_marks}`;
  document.querySelector("#status-pill").textContent = `${result.grading_status} · ${result.confidence_level}`;
  document.querySelector("#feedback").textContent = result.feedback_for_student || "—";
  document.querySelector("#transcription").textContent = result.student_answer_transcription || "No transcription returned.";

  renderList("#correct-elements", result.correct_elements);
  renderList("#missing-elements", result.missing_or_incorrect_elements);
  renderList("#warnings", result.warnings);
  renderBreakdown(result.marking_breakdown);
}

function renderList(selector, items = []) {
  const list = document.querySelector(selector);
  list.innerHTML = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.textContent = "None.";
    list.append(li);
    return;
  }

  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = typeof item === "string" ? item : item.description;
    list.append(li);
  }
}

function renderBreakdown(items = []) {
  const container = document.querySelector("#breakdown");
  container.innerHTML = "";

  if (!items.length) {
    container.textContent = "No marking breakdown returned.";
    return;
  }

  for (const item of items) {
    const row = document.createElement("div");
    row.className = "breakdown-row";
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(item.mark_scheme_point)}</strong>
        <p><em>Evidence:</em> ${escapeHtml(item.evidence_from_answer)}</p>
        <p>${escapeHtml(item.rationale)}</p>
      </div>
      <div class="breakdown-score">${item.marks_awarded}/${item.marks_available}</div>
    `;
    container.append(row);
  }
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
