document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll(".save-question").forEach(function (button) {
        button.addEventListener("click", async function () {
            const form = new URLSearchParams({
                question: button.dataset.question,
                category: button.dataset.category,
                difficulty: button.dataset.difficulty
            });
            const response = await fetch("/questions/save", {
                method: "POST",
                headers: {"Content-Type": "application/x-www-form-urlencoded"},
                body: form
            });
            if (response.ok) {
                const data = await response.json();
                button.classList.toggle("saved", data.saved);
                button.textContent = data.saved ? "Saved" : "Save";
            }
        });
    });
    const savedTheme = localStorage.getItem("interviewmate-theme");
    if (savedTheme === "light") document.body.classList.add("light-mode");
    const themeSelect = document.querySelector('select[name="theme"]');
    if (themeSelect) {
        themeSelect.addEventListener("change", function () {
            localStorage.setItem("interviewmate-theme", themeSelect.value);
            document.body.classList.toggle("light-mode", themeSelect.value === "light");
        });
    }

    const menuToggle = document.querySelector(".menu-toggle");
    const sidebar = document.querySelector(".sidebar");
    if (menuToggle && sidebar) {
        menuToggle.addEventListener("click", () => sidebar.classList.toggle("open"));
    }

    const canvas = document.querySelector("#progress-chart");
    if (canvas) {
        const ctx = canvas.getContext("2d");
        const labels = JSON.parse(canvas.dataset.labels || "[]");
        const values = JSON.parse(canvas.dataset.values || "[]");
        const width = canvas.clientWidth || 600;
        const height = 190;
        canvas.width = width * window.devicePixelRatio;
        canvas.height = height * window.devicePixelRatio;
        ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
        ctx.clearRect(0, 0, width, height);
        ctx.font = "11px DM Sans, Arial";
        ctx.textAlign = "center";
        ctx.fillStyle = "#7d879e";
        ctx.strokeStyle = "rgba(148,163,184,.09)";
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = 18 + i * 34;
            ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(width - 10, y); ctx.stroke();
        }
        if (!values.length) {
            ctx.fillText("Complete an interview to start seeing progress", width / 2, height / 2);
        } else {
            const chartW = width - 42;
            const chartH = 145;
            const step = chartW / Math.max(values.length - 1, 1);
            const points = values.map((value, i) => ({
                x: 32 + i * step,
                y: 160 - (Math.max(0, Math.min(100, value)) / 100) * chartH
            }));
            const gradient = ctx.createLinearGradient(0, 20, 0, height);
            gradient.addColorStop(0, "rgba(124,131,255,.28)");
            gradient.addColorStop(1, "rgba(124,131,255,0)");
            ctx.beginPath();
            ctx.moveTo(points[0].x, 160);
            points.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.lineTo(points[points.length - 1].x, 160);
            ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
            ctx.beginPath();
            points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
            ctx.strokeStyle = "#858fff"; ctx.lineWidth = 3; ctx.stroke();
            points.forEach((p, i) => {
                ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
                ctx.fillStyle = "#dfe3ff"; ctx.fill();
                ctx.fillStyle = "#7d879e";
                ctx.fillText(labels[i] || "", p.x, 180);
            });
        }
    }

    const answerField = document.querySelector("#answer");
    const wordCount = document.querySelector("#word-count");
    if (answerField && wordCount) {
        function updateWordCount() {
            const words = answerField.value.trim().match(/\S+/g) || [];
            wordCount.textContent = `${words.length} ${words.length === 1 ? "word" : "words"}`;
            localStorage.setItem("interviewmate-answer-draft", answerField.value);

            const text = answerField.value.toLowerCase();
            const detailCheck = document.querySelector("#check-detail");
            const structureCheck = document.querySelector("#check-structure");
            const exampleCheck = document.querySelector("#check-example");

            if (detailCheck) {
                detailCheck.dataset.state = words.length >= 25 ? "ready" : "pending";
            }
            if (structureCheck) {
                const hasStructure = /first|then|next|finally|however|because|therefore/.test(text);
                structureCheck.dataset.state = hasStructure ? "ready" : "pending";
            }
            if (exampleCheck) {
                const hasExample = /for example|for instance|in my|when i|i used|we used|project|as a result/.test(text);
                exampleCheck.dataset.state = hasExample ? "ready" : "pending";
            }
        }

        answerField.addEventListener("input", updateWordCount);
        const savedDraft = localStorage.getItem("interviewmate-answer-draft");
        if (savedDraft && !answerField.value) {
            answerField.value = savedDraft;
        }
        const answerForm = answerField.closest("form");
        if (answerForm) {
            answerForm.addEventListener("submit", function () {
                localStorage.removeItem("interviewmate-answer-draft");
            });
        }
        updateWordCount();
    }

    const timer = document.querySelector("#answer-timer");
    if (timer && answerField) {
        let remaining = Number(timer.dataset.seconds || 120);
        const timerValue = document.querySelector("#timer-value");
        const timerStatus = document.querySelector("#timer-status");
        const timerForm = answerField.closest("form");
        let submitted = false;

        const interval = window.setInterval(function () {
            remaining -= 1;
            const minutes = Math.floor(Math.max(0, remaining) / 60);
            const seconds = Math.max(0, remaining) % 60;
            if (timerValue) {
                timerValue.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
            }
            timer.classList.toggle("timer-warning", remaining <= 30 && remaining > 0);

            if (remaining <= 30 && remaining > 0 && timerStatus) {
                timerStatus.textContent = "Wrap up and submit your answer";
            }

            if (remaining <= 0 && !submitted) {
                submitted = true;
                window.clearInterval(interval);
                timer.classList.add("timer-expired");
                if (timerStatus) {
                    timerStatus.textContent = "Time is up — submitting your answer";
                }
                localStorage.removeItem("interviewmate-answer-draft");
                answerField.removeAttribute("required");
                if (timerForm) timerForm.submit();
            }
        }, 1000);
    }

    const roadmapChecks = document.querySelectorAll("#roadmap-tasks .task-row input");
    if (roadmapChecks.length) {
        const savedTasks = JSON.parse(localStorage.getItem("interviewmate-roadmap") || "[]");
        roadmapChecks.forEach(function (checkbox, index) {
            checkbox.checked = Boolean(savedTasks[index]);
            checkbox.addEventListener("change", function () {
                const completed = Array.from(roadmapChecks).map(item => item.checked);
                localStorage.setItem("interviewmate-roadmap", JSON.stringify(completed));
            });
        });
    }

    const dailyTasks = document.querySelector("#daily-tasks");
    if (dailyTasks) {
        const checks = Array.from(dailyTasks.querySelectorAll("[data-daily-task]"));
        const progress = document.querySelector("#daily-task-progress");
        const resetButton = document.querySelector("#reset-daily-tasks");
        const storageKey = `interviewmate-daily-${dailyTasks.dataset.taskDate}`;
        let completed = JSON.parse(localStorage.getItem(storageKey) || "[]");

        function updateDailyTasks() {
            completed = checks.map(check => check.checked);
            localStorage.setItem(storageKey, JSON.stringify(completed));
            const count = completed.filter(Boolean).length;
            if (progress) progress.textContent = `${count} of ${checks.length} complete`;
        }

        checks.forEach(function (check, index) {
            check.checked = Boolean(completed[index]);
            check.addEventListener("change", updateDailyTasks);
        });
        updateDailyTasks();
        if (resetButton) {
            resetButton.addEventListener("click", function () {
                checks.forEach(check => { check.checked = false; });
                updateDailyTasks();
            });
        }
    }

    const quizForm = document.querySelector("#interview-quiz");
    const quizScore = document.querySelector("#quiz-score");
    const quizReset = document.querySelector("#quiz-reset");
    if (quizForm && quizScore) {
        const quizQuestions = Array.from(quizForm.querySelectorAll(".quiz-question"));
        quizForm.addEventListener("submit", function (event) {
            event.preventDefault();
            let correct = 0;
            quizQuestions.forEach(function (question) {
                const selected = question.querySelector("input:checked");
                const feedback = question.querySelector(".quiz-feedback");
                const isCorrect = selected && Number(selected.value) === Number(question.dataset.answer);
                question.classList.toggle("quiz-correct", Boolean(isCorrect));
                question.classList.toggle("quiz-incorrect", !isCorrect);
                if (isCorrect) correct += 1;
                feedback.textContent = `${selected ? (isCorrect ? "Correct. " : "Not quite. ") : "No answer selected. "} ${question.dataset.explanation}`;
            });
            quizScore.textContent = `Score: ${correct} / ${quizQuestions.length}`;
        });
        if (quizReset) {
            quizReset.addEventListener("click", function () {
                quizForm.reset();
                quizQuestions.forEach(function (question) {
                    question.classList.remove("quiz-correct", "quiz-incorrect");
                    question.querySelector(".quiz-feedback").textContent = "";
                });
                quizScore.textContent = "";
            });
        }
    }

    document.querySelectorAll("[data-demo-toggle]").forEach(function (button) {
        button.addEventListener("click", function () {
            const isEnabled = button.getAttribute("aria-pressed") !== "true";
            button.setAttribute("aria-pressed", String(isEnabled));
            const control = button.textContent.trim().split(" ")[0];
            const setting = control === "Mic" ? "Mic" : "Camera";
            button.textContent = `${setting} ${isEnabled ? (setting === "Mic" ? "on" : "on") : (setting === "Mic" ? "muted" : "off")} (demo)`;
        });
    });

    const speakButton = document.querySelector("#speak-question");
    const voiceStatus = document.querySelector("#voice-status");
    const audioPlayer = document.querySelector("#question-audio");
    const copilotForm = document.querySelector("#copilot-form");
    const copilotInput = document.querySelector("#copilot-input");
    const copilotMessages = document.querySelector("#copilot-messages");
    const copilotStatus = document.querySelector("#copilot-status");
    const copilotMic = document.querySelector("#copilot-mic");
    const copilotSpeak = document.querySelector("#copilot-speak");
    const copilotAudio = document.querySelector("#copilot-audio");
    let lastCopilotReply = "";
    if (copilotForm && copilotInput && copilotMessages && copilotStatus) {
        document.querySelectorAll(".copilot-shortcut").forEach(function (shortcut) {
            shortcut.addEventListener("click", function () {
                copilotInput.value = shortcut.dataset.prompt || "";
                copilotInput.focus();
            });
        });

        if (copilotMic) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRecognition) {
                copilotMic.disabled = true;
                copilotMic.textContent = "Microphone unavailable";
            } else {
                const recognition = new SpeechRecognition();
                recognition.lang = "en-US";
                recognition.interimResults = false;
                recognition.onstart = () => {
                    copilotMic.disabled = true;
                    copilotStatus.textContent = "Listening...";
                };
                recognition.onresult = (event) => {
                    copilotInput.value = event.results[0][0].transcript;
                    copilotStatus.textContent = "Voice captured. Press Ask Copilot.";
                    copilotInput.focus();
                };
                recognition.onerror = () => {
                    copilotStatus.textContent = "Microphone input was not captured.";
                };
                recognition.onend = () => {
                    copilotMic.disabled = false;
                };
                copilotMic.addEventListener("click", () => recognition.start());
            }
        }

        if (copilotSpeak && copilotAudio) {
            copilotSpeak.addEventListener("click", async function () {
                if (!lastCopilotReply) return;
                copilotSpeak.disabled = true;
                copilotStatus.textContent = "Preparing spoken feedback...";
                try {
                    const response = await fetch("/api/copilot-audio", {
                        method: "POST",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({reply: lastCopilotReply})
                    });
                    if (!response.ok) {
                        const data = await response.json();
                        throw new Error(data.error || "Could not generate audio.");
                    }
                    if (copilotAudio.src) URL.revokeObjectURL(copilotAudio.src);
                    copilotAudio.src = URL.createObjectURL(await response.blob());
                    await copilotAudio.play();
                    copilotStatus.textContent = "Reading the last reply...";
                } catch (error) {
                    copilotStatus.textContent = error.message || "Could not generate audio.";
                } finally {
                    copilotSpeak.disabled = false;
                }
            });
        }

        copilotForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            const message = copilotInput.value.trim();
            if (!message) return;
            const userMessage = document.createElement("div");
            userMessage.className = "copilot-message user";
            userMessage.textContent = message;
            copilotMessages.appendChild(userMessage);
            copilotInput.value = "";
            copilotStatus.textContent = "Copilot is thinking...";
            copilotForm.querySelector("button").disabled = true;
            try {
                const response = await fetch("/api/copilot", {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({message})
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Could not contact Copilot.");
                const assistantMessage = document.createElement("div");
                assistantMessage.className = "copilot-message assistant";
                assistantMessage.textContent = data.reply;
                copilotMessages.appendChild(assistantMessage);
                lastCopilotReply = data.reply;
                if (copilotSpeak) copilotSpeak.disabled = false;
                copilotMessages.scrollTop = copilotMessages.scrollHeight;
                copilotStatus.textContent = "";
            } catch (error) {
                copilotStatus.textContent = error.message || "Could not contact Copilot.";
            } finally {
                copilotForm.querySelector("button").disabled = false;
            }
        });
    }

    if (!speakButton || !voiceStatus || !audioPlayer) {
        return;
    }

    let audioUrl;
    speakButton.addEventListener("click", async function () {
        speakButton.disabled = true;
        voiceStatus.textContent = "Preparing your question...";

        try {
            const response = await fetch(speakButton.dataset.audioUrl, {
                method: "POST",
                headers: { "X-Requested-With": "XMLHttpRequest" }
            });
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Could not generate question audio.");
            }

            const audioBlob = await response.blob();
            if (audioUrl) {
                URL.revokeObjectURL(audioUrl);
            }
            audioUrl = URL.createObjectURL(audioBlob);
            audioPlayer.src = audioUrl;
            audioPlayer.hidden = false;
            audioPlayer.load();

            try {
                await audioPlayer.play();
                voiceStatus.textContent = "Playing your question...";
            } catch {
                voiceStatus.textContent = "Audio is ready. Press play to hear the question.";
            }
        } catch (error) {
            voiceStatus.textContent = error.message || "Could not generate question audio.";
        } finally {
            speakButton.disabled = false;
        }
    });

    audioPlayer.addEventListener("ended", function () {
        voiceStatus.textContent = "Question audio finished.";
    });
});