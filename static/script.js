document.addEventListener("DOMContentLoaded", function () {
    let isInterviewPaused = false;
    let answerRecognition = null;
    let answerRecognitionActive = false;
    const landingPage = document.querySelector(".landing");
    const revealElements = landingPage ? landingPage.querySelectorAll("[data-reveal]") : [];
    if (landingPage && revealElements.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        landingPage.classList.add("motion-ready");
        if ("IntersectionObserver" in window) {
            const revealObserver = new IntersectionObserver(function (entries, observer) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        entry.target.classList.add("is-visible");
                        observer.unobserve(entry.target);
                    }
                });
            }, {threshold: 0.14, rootMargin: "0px 0px -24px 0px"});
            revealElements.forEach(element => revealObserver.observe(element));
        } else {
            revealElements.forEach(element => element.classList.add("is-visible"));
        }
    }

    const sphereScene = document.querySelector(".lp-sphere-scene");
    if (
        sphereScene &&
        window.matchMedia("(pointer: fine)").matches &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
        sphereScene.addEventListener("pointermove", function (event) {
            const bounds = sphereScene.getBoundingClientRect();
            const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
            const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
            sphereScene.style.setProperty("--pointer-x", `${horizontal * 14}deg`);
            sphereScene.style.setProperty("--pointer-y", `${vertical * -14}deg`);
        });
        sphereScene.addEventListener("pointerleave", function () {
            sphereScene.style.setProperty("--pointer-x", "0deg");
            sphereScene.style.setProperty("--pointer-y", "0deg");
        });
    }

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
    const themeSelect = document.querySelector('select[name="theme"]');
    if (themeSelect) {
        themeSelect.addEventListener("change", function () {
            document.body.classList.toggle("light-mode", themeSelect.value === "light");
        });
    }

    const menuToggle = document.querySelector(".menu-toggle");
    const sidebar = document.querySelector(".sidebar");
    if (menuToggle && sidebar) {
        menuToggle.addEventListener("click", () => sidebar.classList.toggle("open"));
    }

    const answerField = document.querySelector("#answer");
    const wordCount = document.querySelector("#word-count");
    const pauseInterviewButton = document.querySelector("#pause-interview");
    if (pauseInterviewButton) {
        pauseInterviewButton.addEventListener("click", function () {
            isInterviewPaused = !isInterviewPaused;
            pauseInterviewButton.setAttribute("aria-pressed", String(isInterviewPaused));
            pauseInterviewButton.textContent = isInterviewPaused ? "Resume timer" : "Pause timer";
            const timerStatus = document.querySelector("#timer-status");
            if (timerStatus) {
                timerStatus.textContent = isInterviewPaused
                    ? "Interview paused"
                    : "Timer resumed — continue your answer";
            }
            if (isInterviewPaused && answerRecognitionActive) answerRecognition.stop();
            const questionAudio = document.querySelector("#question-audio");
            if (isInterviewPaused && questionAudio) questionAudio.pause();
            const voiceAnswerStatus = document.querySelector("#voice-answer-status");
            if (isInterviewPaused && voiceAnswerStatus) {
                voiceAnswerStatus.textContent = "Interview paused. Resume the timer to continue.";
            }
        });
    }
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
            if (isInterviewPaused) return;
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
                if (answerRecognitionActive) answerRecognition.stop();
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

    const enablePreviewDevices = document.querySelector("#preview-enable-devices");
    const previewCamera = document.querySelector("#preview-camera");
    const previewCameraPlaceholder = document.querySelector(".candidate-avatar");
    const previewCameraLabel = document.querySelector("#preview-camera-label");
    const previewMicStatus = document.querySelector("#preview-mic-status");
    const previewDeviceStatus = document.querySelector("#preview-device-status");
    const previewMicToggle = document.querySelector("#preview-mic-toggle");
    const previewCameraToggle = document.querySelector("#preview-camera-toggle");
    const previewMicMeter = document.querySelector("#preview-mic-meter");
    if (enablePreviewDevices && previewCamera && previewDeviceStatus) {
        let localStream = null;
        let audioContext = null;
        let meterFrame = 0;

        function setPreviewStatus(message) {
            previewDeviceStatus.textContent = message;
        }

        function stopLocalDevices() {
            if (meterFrame) window.cancelAnimationFrame(meterFrame);
            if (localStream) localStream.getTracks().forEach(track => track.stop());
            if (audioContext && audioContext.state !== "closed") {
                audioContext.close().catch(error => {
                    console.error("Could not close the local microphone meter.", error);
                });
            }
        }

        function updateMicMeter(analyser, samples) {
            analyser.getByteTimeDomainData(samples);
            let total = 0;
            samples.forEach(sample => {
                const normalized = (sample - 128) / 128;
                total += normalized * normalized;
            });
            const level = Math.min(100, Math.round(Math.sqrt(total / samples.length) * 260));
            const meterFill = previewMicMeter && previewMicMeter.querySelector("span");
            if (meterFill) meterFill.style.width = `${level}%`;
            if (previewMicMeter) previewMicMeter.setAttribute("aria-valuenow", String(level));
            meterFrame = window.requestAnimationFrame(() => updateMicMeter(analyser, samples));
        }

        enablePreviewDevices.addEventListener("click", async function () {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                setPreviewStatus("Camera and microphone preview needs a supported browser and a secure HTTPS or localhost connection.");
                enablePreviewDevices.disabled = true;
                return;
            }

            enablePreviewDevices.disabled = true;
            setPreviewStatus("Waiting for camera and microphone permission...");
            try {
                localStream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: {facingMode: "user"}
                });
                previewCamera.srcObject = localStream;
                previewCamera.hidden = false;
                if (previewCameraPlaceholder) previewCameraPlaceholder.hidden = true;
                if (previewCameraLabel) previewCameraLabel.textContent = "CAMERA ON";
                if (previewMicStatus) previewMicStatus.textContent = "Microphone on · local only";

                const videoTrack = localStream.getVideoTracks()[0];
                const audioTrack = localStream.getAudioTracks()[0];
                if (previewCameraToggle && videoTrack) {
                    previewCameraToggle.disabled = false;
                    previewCameraToggle.setAttribute("aria-pressed", "true");
                    previewCameraToggle.textContent = "Camera on";
                    previewCameraToggle.addEventListener("click", function () {
                        videoTrack.enabled = !videoTrack.enabled;
                        previewCamera.hidden = !videoTrack.enabled;
                        if (previewCameraPlaceholder) previewCameraPlaceholder.hidden = videoTrack.enabled;
                        if (previewCameraLabel) previewCameraLabel.textContent = videoTrack.enabled ? "CAMERA ON" : "CAMERA OFF";
                        previewCameraToggle.setAttribute("aria-pressed", String(videoTrack.enabled));
                        previewCameraToggle.textContent = videoTrack.enabled ? "Camera on" : "Camera off";
                    });
                }
                if (previewMicToggle && audioTrack) {
                    previewMicToggle.disabled = false;
                    previewMicToggle.setAttribute("aria-pressed", "true");
                    previewMicToggle.textContent = "Mic on";
                    previewMicToggle.addEventListener("click", function () {
                        audioTrack.enabled = !audioTrack.enabled;
                        previewMicToggle.setAttribute("aria-pressed", String(audioTrack.enabled));
                        previewMicToggle.textContent = audioTrack.enabled ? "Mic on" : "Mic muted";
                        if (previewMicStatus) {
                            previewMicStatus.textContent = audioTrack.enabled
                                ? "Microphone on · local only"
                                : "Microphone muted";
                        }
                    });
                }

                const AudioContext = window.AudioContext || window.webkitAudioContext;
                if (AudioContext && audioTrack && previewMicMeter) {
                    try {
                        audioContext = new AudioContext();
                        const analyser = audioContext.createAnalyser();
                        analyser.fftSize = 256;
                        audioContext.createMediaStreamSource(localStream).connect(analyser);
                        if (audioContext.state === "suspended") await audioContext.resume();
                        updateMicMeter(analyser, new Uint8Array(analyser.fftSize));
                    } catch (error) {
                        console.error("Could not start the local microphone input meter.", error);
                        setPreviewStatus("Camera and microphone are active locally, but the microphone level meter could not start.");
                    }
                }

                previewCamera.play().catch(error => {
                    console.error("Could not play the local camera preview.", error);
                    setPreviewStatus("Camera is connected locally. Select the camera preview to start video.");
                });
                enablePreviewDevices.textContent = "Devices enabled";
                enablePreviewDevices.disabled = true;
                if (!audioContext) {
                    setPreviewStatus("Camera and microphone are active in this browser only. They are not recorded or sent.");
                } else if (previewDeviceStatus.textContent === "Waiting for camera and microphone permission...") {
                    setPreviewStatus("Camera and microphone are active in this browser only. They are not recorded or sent.");
                }
            } catch (error) {
                console.error("Could not start the local camera and microphone preview.", error);
                const messages = {
                    NotAllowedError: "Camera or microphone permission was denied. Allow access in your browser settings and try again.",
                    NotFoundError: "No camera or microphone was found on this device.",
                    NotReadableError: "The camera or microphone is busy in another app. Close it and try again.",
                    OverconstrainedError: "The requested camera or microphone setting is not available.",
                    SecurityError: "Camera and microphone access requires a secure HTTPS or localhost connection."
                };
                setPreviewStatus(messages[error.name] || `Could not start camera and microphone: ${error.name || "unknown error"}.`);
                enablePreviewDevices.disabled = false;
            }
        });

        window.addEventListener("pagehide", stopLocalDevices, {once: true});
    }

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
    const startVoiceAnswer = document.querySelector("#start-voice-answer");
    const stopVoiceAnswer = document.querySelector("#stop-voice-answer");
    const voiceAnswerStatus = document.querySelector("#voice-answer-status");
    const voiceWaveform = document.querySelector("#voice-waveform");
    if (startVoiceAnswer && stopVoiceAnswer && voiceAnswerStatus && answerField) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            startVoiceAnswer.disabled = true;
            startVoiceAnswer.textContent = "Voice input unavailable";
            voiceAnswerStatus.textContent = "Speech recognition is not supported in this browser. You can still type your answer.";
        } else {
            answerRecognition = new SpeechRecognition();
            answerRecognition.lang = document.documentElement.lang || "en-US";
            answerRecognition.continuous = true;
            answerRecognition.interimResults = true;
            let transcriptBase = "";
            let finalTranscript = "";
            let speechError = false;
            let receivedSpeech = false;

            answerRecognition.onstart = function () {
                answerRecognitionActive = true;
                speechError = false;
                receivedSpeech = false;
                startVoiceAnswer.disabled = true;
                stopVoiceAnswer.disabled = false;
                if (voiceWaveform) voiceWaveform.classList.add("is-listening");
                voiceAnswerStatus.textContent = "Listening… Your live transcript will appear in the answer field.";
            };
            answerRecognition.onresult = function (event) {
                let interimTranscript = "";
                for (let index = event.resultIndex; index < event.results.length; index += 1) {
                    const transcript = event.results[index][0].transcript.trim();
                    if (event.results[index].isFinal) {
                        finalTranscript = `${finalTranscript} ${transcript}`.trim();
                    } else {
                        interimTranscript = `${interimTranscript} ${transcript}`.trim();
                    }
                }
                receivedSpeech = receivedSpeech || Boolean(finalTranscript || interimTranscript);
                answerField.value = [transcriptBase, finalTranscript, interimTranscript]
                    .filter(Boolean).join(" ");
                answerField.dispatchEvent(new Event("input", {bubbles: true}));
                voiceAnswerStatus.textContent = interimTranscript
                    ? "Transcribing your answer…"
                    : "Transcript captured. Keep speaking or stop when you are ready.";
            };
            answerRecognition.onerror = function (event) {
                speechError = true;
                const messages = {
                    "not-allowed": "Microphone permission was denied. Allow access in your browser settings.",
                    "no-speech": "No speech was detected. Try again or type your answer.",
                    "network": "The browser speech service is unavailable. Try again or type your answer."
                };
                voiceAnswerStatus.textContent = messages[event.error]
                    || "Voice transcription stopped. You can continue by typing.";
            };
            answerRecognition.onend = function () {
                answerRecognitionActive = false;
                startVoiceAnswer.disabled = false;
                stopVoiceAnswer.disabled = true;
                if (voiceWaveform) voiceWaveform.classList.remove("is-listening");
                if (isInterviewPaused) {
                    voiceAnswerStatus.textContent = "Interview paused. Resume the timer to continue.";
                } else if (!speechError && receivedSpeech) {
                    voiceAnswerStatus.textContent = "Voice capture stopped. Review and edit your answer before submitting.";
                } else if (!speechError) {
                    voiceAnswerStatus.textContent = "Voice capture stopped. You can type your answer or try again.";
                }
            };
            startVoiceAnswer.addEventListener("click", function () {
                if (isInterviewPaused) {
                    voiceAnswerStatus.textContent = "Resume the interview timer before using voice input.";
                    return;
                }
                transcriptBase = answerField.value.trim();
                finalTranscript = "";
                try {
                    answerRecognition.start();
                } catch (error) {
                    voiceAnswerStatus.textContent = error.name === "InvalidStateError"
                        ? "Voice capture is already active. Stop listening before restarting."
                        : "Could not start voice capture. Check your browser microphone settings.";
                }
            });
            stopVoiceAnswer.addEventListener("click", function () {
                if (answerRecognitionActive) answerRecognition.stop();
            });
        }
    }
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