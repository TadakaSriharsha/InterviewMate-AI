/* Progressive page polish: loader, optional charts/WebGL, filters, and theme toggle. */
document.addEventListener("DOMContentLoaded", function () {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loader = document.querySelector("#page-loader");

    if (loader) {
        const progress = loader.querySelector(".loader-progress");
        const progressFill = progress && progress.querySelector("i");
        const percent = loader.querySelector(".loader-percent");
        const tip = loader.querySelector(".loader-tip");
        const tips = [
            "Practice out loud for better recall.",
            "Use a specific example to make answers memorable.",
            "Small, consistent sessions build interview confidence."
        ];
        let value = 0;
        let tipIndex = 0;
        let interval;
        let tipInterval;
        const setProgress = function (nextValue) {
            value = Math.min(100, nextValue);
            if (progressFill) progressFill.style.width = `${value}%`;
            if (percent) percent.textContent = `${value}%`;
            if (progress) progress.setAttribute("aria-valuenow", String(value));
        };
        const finishLoading = function () {
            window.clearInterval(interval);
            window.clearInterval(tipInterval);
            setProgress(100);
            window.setTimeout(function () {
                loader.classList.remove("is-visible");
                loader.setAttribute("aria-hidden", "true");
            }, reducedMotion ? 0 : 160);
        };

        if (!reducedMotion) {
            loader.classList.add("is-visible");
            interval = window.setInterval(function () {
                setProgress(Math.min(92, value + Math.max(1, (92 - value) * 0.12)));
            }, 45);
            tipInterval = window.setInterval(function () {
                tipIndex = (tipIndex + 1) % tips.length;
                if (tip) tip.textContent = tips[tipIndex];
            }, 1800);
            window.addEventListener("load", finishLoading, {once: true});
            window.setTimeout(finishLoading, 1050);
        } else {
            loader.setAttribute("aria-hidden", "true");
        }
        window.addEventListener("pagehide", function () {
            window.clearInterval(interval);
            window.clearInterval(tipInterval);
        }, {once: true});

        document.querySelectorAll('a[href]').forEach(function (link) {
            link.addEventListener("click", function (event) {
                const destination = new URL(link.href, window.location.href);
                if (
                    event.defaultPrevented || event.button !== 0 || event.metaKey ||
                    event.ctrlKey || event.shiftKey || event.altKey || link.target ||
                    link.hasAttribute("download") || destination.origin !== window.location.origin ||
                    destination.pathname === window.location.pathname ||
                    destination.hash && destination.pathname === window.location.pathname ||
                    reducedMotion
                ) return;
                loader.classList.add("is-visible");
                loader.removeAttribute("aria-hidden");
                window.setTimeout(function () {
                    window.location.assign(destination.href);
                }, 110);
            });
        });
    }

    document.querySelectorAll("[data-counter-value]").forEach(function (counter) {
        const target = Number(counter.textContent);
        if (!Number.isFinite(target) || reducedMotion) return;
        const startedAt = performance.now();
        const duration = 650;
        const animate = function (now) {
            const progress = Math.min(1, (now - startedAt) / duration);
            counter.textContent = String(Math.round(target * (1 - Math.pow(1 - progress, 3))));
            if (progress < 1) window.requestAnimationFrame(animate);
        };
        window.requestAnimationFrame(animate);
    });

    const themeButton = document.querySelector(".theme-toggle");
    const themeSelect = document.querySelector('select[name="theme"]');
    const updateThemeButton = function () {
        const isLight = document.body.classList.contains("light-mode");
        if (themeButton) {
            themeButton.setAttribute("aria-pressed", String(isLight));
            themeButton.setAttribute("aria-label", isLight ? "Switch to dark theme" : "Switch to light theme");
            themeButton.title = isLight ? "Switch to dark theme" : "Switch to light theme";
        }
        if (themeSelect) themeSelect.value = isLight ? "light" : "dark";
    };
    try {
        const savedTheme = window.localStorage.getItem("interviewmate-theme");
        if (savedTheme === "light" || savedTheme === "dark") {
            document.body.classList.toggle("light-mode", savedTheme === "light");
        }
    } catch (error) {
        console.warn("Could not read the saved theme preference.", error);
    }
    updateThemeButton();
    if (themeButton) {
        themeButton.addEventListener("click", function () {
            const isLight = document.body.classList.toggle("light-mode");
            updateThemeButton();
            try {
                window.localStorage.setItem("interviewmate-theme", isLight ? "light" : "dark");
            } catch (error) {
                console.warn("Could not save the theme preference.", error);
            }
        });
    }
    if (themeSelect) {
        themeSelect.addEventListener("change", function () {
            try {
                window.localStorage.setItem(
                    "interviewmate-theme", themeSelect.value === "light" ? "light" : "dark"
                );
            } catch (error) {
                console.warn("Could not save the theme preference.", error);
            }
        });
    }

    const quickActions = document.querySelector("[data-quick-actions]");
    if (quickActions) {
        const quickActionsToggle = quickActions.querySelector(".quick-actions-toggle");
        const quickActionsMenu = quickActions.querySelector(".quick-actions-menu");
        const setQuickActionsOpen = function (isOpen) {
            quickActionsToggle.setAttribute("aria-expanded", String(isOpen));
            quickActionsToggle.setAttribute(
                "aria-label", isOpen ? "Close quick actions" : "Open quick actions"
            );
            quickActionsMenu.hidden = !isOpen;
            quickActions.classList.toggle("is-open", isOpen);
        };

        quickActionsToggle.addEventListener("click", function () {
            setQuickActionsOpen(quickActionsToggle.getAttribute("aria-expanded") !== "true");
        });
        quickActionsMenu.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", function () {
                setQuickActionsOpen(false);
            });
        });
        document.addEventListener("click", function (event) {
            if (
                quickActionsToggle.getAttribute("aria-expanded") === "true" &&
                !quickActions.contains(event.target)
            ) {
                setQuickActionsOpen(false);
            }
        });
        document.addEventListener("keydown", function (event) {
            if (
                event.key === "Escape" &&
                quickActionsToggle.getAttribute("aria-expanded") === "true"
            ) {
                setQuickActionsOpen(false);
                quickActionsToggle.focus();
            }
        });
    }

    const search = document.querySelector("#session-search");
    const roleFilter = document.querySelector("#session-role");
    const difficultyFilter = document.querySelector("#session-difficulty");
    const sessionRows = Array.from(document.querySelectorAll(".session-entry"));
    const emptyFilter = document.querySelector("#session-empty");
    const filterSessions = function () {
        const query = search ? search.value.trim().toLowerCase() : "";
        const role = roleFilter ? roleFilter.value.toLowerCase() : "";
        const difficulty = difficultyFilter ? difficultyFilter.value.toLowerCase() : "";
        let visibleCount = 0;
        sessionRows.forEach(function (row) {
            const matches = (!query || row.dataset.role.includes(query) || row.dataset.difficulty.includes(query))
                && (!role || row.dataset.role === role)
                && (!difficulty || row.dataset.difficulty === difficulty);
            row.hidden = !matches;
            if (matches) visibleCount += 1;
        });
        if (emptyFilter) emptyFilter.hidden = visibleCount > 0;
    };
    if (search) search.addEventListener("input", filterSessions);
    if (roleFilter) roleFilter.addEventListener("change", filterSessions);
    if (difficultyFilter) difficultyFilter.addEventListener("change", filterSessions);

    document.querySelectorAll("button, .button").forEach(function (button) {
        button.classList.add("ripple-host");
        button.addEventListener("click", function (event) {
            if (reducedMotion) return;
            const bounds = button.getBoundingClientRect();
            const ripple = document.createElement("span");
            ripple.className = "ripple-dot";
            ripple.style.left = `${event.clientX - bounds.left - 6}px`;
            ripple.style.top = `${event.clientY - bounds.top - 6}px`;
            button.appendChild(ripple);
            window.setTimeout(function () { ripple.remove(); }, 600);
        });
    });

    if (!reducedMotion && window.matchMedia("(pointer: fine)").matches) {
        document.querySelectorAll(".metric-card").forEach(function (card) {
            card.addEventListener("pointermove", function (event) {
                const bounds = card.getBoundingClientRect();
                const x = (event.clientX - bounds.left) / bounds.width - 0.5;
                const y = (event.clientY - bounds.top) / bounds.height - 0.5;
                card.classList.add("tilt-active");
                card.classList.remove("tilt-reset");
                card.style.transform = `perspective(850px) rotateX(${y * -4}deg) rotateY(${x * 4}deg) translateY(-2px)`;
            });
            card.addEventListener("pointerleave", function () {
                card.classList.add("tilt-reset");
                card.classList.remove("tilt-active");
                card.style.transform = "";
            });
        });
    }

    const analyticsElement = document.querySelector("#dashboard-analytics");
    if (analyticsElement) {
        try {
            const analytics = JSON.parse(analyticsElement.textContent);
            renderDashboardCharts(analytics);
        } catch (error) {
            console.error("Could not read dashboard analytics.", error);
            document.querySelectorAll("[data-chart-skeleton]").forEach(function (skeleton) {
                skeleton.textContent = "Analytics could not be loaded.";
                skeleton.classList.remove("is-hidden");
            });
        }
    }

    const feedbackJob = document.querySelector("#feedback-job");
    if (feedbackJob && feedbackJob.dataset.statusUrl) {
        const statusMessage = document.querySelector("#feedback-message");
        const retryLink = document.querySelector("#feedback-retry");
        let failures = 0;
        const checkFeedbackStatus = async function () {
            try {
                const response = await fetch(feedbackJob.dataset.statusUrl, {cache: "no-store"});
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || "Feedback status is unavailable.");
                failures = 0;
                if (result.status === "complete") {
                    if (statusMessage) statusMessage.textContent = "Your feedback is ready. Opening your results…";
                    window.location.assign(result.result_url);
                    return;
                }
                if (result.status === "failed") {
                    if (statusMessage) statusMessage.textContent = result.message;
                    if (retryLink) retryLink.hidden = false;
                    return;
                }
                if (statusMessage) statusMessage.textContent = result.message || "Reviewing your answers…";
                window.setTimeout(checkFeedbackStatus, 1100);
            } catch (error) {
                failures += 1;
                if (statusMessage) statusMessage.textContent = error.message || "Could not check feedback status.";
                if (retryLink) retryLink.hidden = false;
                if (failures < 3) window.setTimeout(checkFeedbackStatus, 1800);
            }
        };
        checkFeedbackStatus();
    }

    initThreeHero(reducedMotion);
});

function renderDashboardCharts(analytics) {
    const skeletons = document.querySelectorAll("[data-chart-skeleton]");
    const rubricLabels = Object.keys(analytics.rubric || {});
    const colors = {
        text: getComputedStyle(document.body).getPropertyValue("--muted").trim() || "#a9a094",
        grid: getComputedStyle(document.body).getPropertyValue("--line").trim() || "rgba(255,178,96,.15)",
        accent: "#ff9a43"
    };
    if (window.Chart) {
        const trendCanvas = document.querySelector("#score-trend-chart");
        const trend = analytics.score_trend || [];
        if (trendCanvas) {
            new window.Chart(trendCanvas, {
                type: "line",
                data: {
                    labels: trend.map(item => item.date.slice(5)),
                    datasets: [{
                        label: "Average score",
                        data: trend.map(item => item.score),
                        borderColor: colors.accent,
                        backgroundColor: "rgba(255,154,67,.15)",
                        fill: true,
                        tension: 0.35,
                        pointRadius: 3,
                        pointHoverRadius: 5
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        y: {min: 0, max: 100, ticks: {color: colors.text}, grid: {color: colors.grid}},
                        x: {ticks: {color: colors.text, maxTicksLimit: 7}, grid: {display: false}}
                    },
                    plugins: {
                        legend: {display: false},
                        tooltip: {callbacks: {label: context => `${context.parsed.y}/100`}}
                    }
                }
            });
        }
        const radarCanvas = document.querySelector("#rubric-radar-chart");
        if (radarCanvas) {
            new window.Chart(radarCanvas, {
                type: "radar",
                data: {
                    labels: rubricLabels,
                    datasets: [{
                        label: "Average rubric score",
                        data: rubricLabels.map(label => analytics.rubric[label] || 0),
                        borderColor: colors.accent,
                        backgroundColor: "rgba(255,154,67,.18)",
                        pointBackgroundColor: colors.accent,
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        r: {
                            min: 0, max: 100,
                            angleLines: {color: colors.grid},
                            grid: {color: colors.grid},
                            pointLabels: {color: colors.text, font: {size: 10}},
                            ticks: {display: false, stepSize: 20}
                        }
                    },
                    plugins: {legend: {display: false}}
                }
            });
        }
        skeletons.forEach(skeleton => skeleton.classList.add("is-hidden"));
    } else {
        skeletons.forEach(function (skeleton) {
            skeleton.textContent = "Charts are unavailable. Your practice data is still saved.";
        });
    }
    renderActivityHeatmap(analytics.activity || []);
}

function renderActivityHeatmap(activity) {
    const heatmap = document.querySelector("#activity-heatmap");
    if (!heatmap) return;
    const counts = new Map(activity.map(item => [item.date, item.count]));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const firstDay = new Date(today);
    firstDay.setDate(today.getDate() - 83);
    for (let index = 0; index < firstDay.getDay(); index += 1) {
        const emptyCell = document.createElement("span");
        emptyCell.className = "heatmap-day heatmap-empty";
        emptyCell.setAttribute("aria-hidden", "true");
        heatmap.appendChild(emptyCell);
    }
    for (let index = 0; index < 84; index += 1) {
        const day = new Date(firstDay);
        day.setDate(firstDay.getDate() + index);
        if (day > today) break;
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
        const count = counts.get(key) || 0;
        const cell = document.createElement("span");
        cell.className = "heatmap-day";
        cell.dataset.level = String(count === 0 ? 0 : Math.min(4, count));
        cell.title = `${key}: ${count} ${count === 1 ? "session" : "sessions"}`;
        cell.setAttribute("aria-label", cell.title);
        heatmap.appendChild(cell);
    }
}

function initThreeHero(reducedMotion) {
    const hero = document.querySelector(".lp-hero-visual");
    const canvas = hero && hero.querySelector(".three-hero-canvas");
    if (
        !hero || !canvas || reducedMotion ||
        !window.matchMedia("(pointer: fine)").matches ||
        window.navigator.deviceMemory && window.navigator.deviceMemory < 4
    ) return;

    import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then(function (THREE) {
        if (!canvas.isConnected) return;
        try {
            const renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: true});
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
            camera.position.z = 5.2;
            scene.add(new THREE.AmbientLight(0xffdfb5, 1.8));
            const keyLight = new THREE.PointLight(0xff8b38, 5, 12);
            keyLight.position.set(-2, 2, 3);
            scene.add(keyLight);

            const mascot = new THREE.Group();
            scene.add(mascot);
            const head = new THREE.Mesh(
                new THREE.SphereGeometry(1, 40, 32),
                new THREE.MeshStandardMaterial({color: 0xbfc4cd, metalness: 0.72, roughness: 0.28})
            );
            head.scale.set(0.9, 0.88, 0.68);
            mascot.add(head);

            const visor = new THREE.Mesh(
                new THREE.SphereGeometry(0.7, 32, 24),
                new THREE.MeshStandardMaterial({color: 0x17130f, metalness: 0.35, roughness: 0.3})
            );
            visor.scale.set(1, 0.48, 0.24);
            visor.position.set(0, 0.06, 0.58);
            mascot.add(visor);

            [-0.29, 0.29].forEach(function (x) {
                const eye = new THREE.Mesh(
                    new THREE.SphereGeometry(0.075, 16, 12),
                    new THREE.MeshStandardMaterial({
                        color: 0xffae55, emissive: 0xff8b32, emissiveIntensity: 2.2
                    })
                );
                eye.position.set(x, 0.08, 0.78);
                mascot.add(eye);
            });
            const antenna = new THREE.Mesh(
                new THREE.CylinderGeometry(0.025, 0.04, 0.32, 12),
                new THREE.MeshStandardMaterial({color: 0xffa64f, metalness: 0.45, roughness: 0.3})
            );
            antenna.position.set(0, 1.02, 0);
            mascot.add(antenna);
            const antennaTip = new THREE.Mesh(
                new THREE.SphereGeometry(0.085, 14, 12),
                new THREE.MeshStandardMaterial({
                    color: 0xffbd70, emissive: 0xff8733, emissiveIntensity: 1.7
                })
            );
            antennaTip.position.set(0, 1.2, 0);
            mascot.add(antennaTip);

            const orbit = new THREE.Mesh(
                new THREE.TorusGeometry(1.38, 0.014, 8, 100),
                new THREE.MeshStandardMaterial({
                    color: 0xffb565, emissive: 0x7d3510, metalness: 0.5, roughness: 0.4
                })
            );
            orbit.rotation.set(0.85, 0.22, -0.3);
            mascot.add(orbit);

            const pointer = {x: 0, y: 0};
            hero.addEventListener("pointermove", function (event) {
                const bounds = hero.getBoundingClientRect();
                pointer.x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 0.55;
                pointer.y = ((event.clientY - bounds.top) / bounds.height - 0.5) * -0.4;
            });
            hero.addEventListener("pointerleave", function () {
                pointer.x = 0;
                pointer.y = 0;
            });

            const resize = function () {
                const bounds = hero.getBoundingClientRect();
                if (!bounds.width || !bounds.height) return;
                renderer.setSize(bounds.width, bounds.height, false);
                camera.aspect = bounds.width / bounds.height;
                camera.updateProjectionMatrix();
            };
            const resizeObserver = new ResizeObserver(resize);
            resizeObserver.observe(hero);
            resize();
            hero.classList.add("has-three-hero");
            const clock = new THREE.Clock();
            const animate = function () {
                if (!canvas.isConnected) {
                    resizeObserver.disconnect();
                    renderer.dispose();
                    return;
                }
                const elapsed = clock.getElapsedTime();
                mascot.rotation.y += (pointer.x - mascot.rotation.y) * 0.035;
                mascot.rotation.x += (pointer.y - mascot.rotation.x) * 0.035;
                mascot.position.y = Math.sin(elapsed * 1.1) * 0.055;
                orbit.rotation.z += 0.0016;
                renderer.render(scene, camera);
                window.requestAnimationFrame(animate);
            };
            window.requestAnimationFrame(animate);
        } catch (error) {
            console.warn("The optional 3D hero could not be initialized.", error);
            canvas.remove();
        }
    }).catch(function (error) {
        console.warn("The optional 3D hero could not be loaded.", error);
        canvas.remove();
    });
}
