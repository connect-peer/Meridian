/*
 * Meridian app.js
 * ------------------------------------------------------------
 * Meridian runs as a static HTML/CSS/JavaScript app with no build step.
 * Supabase handles Auth, profiles, verified tutors, private verification files,
 * bookings, doubts, and answers.
 *
 * Map of this file (search for these names):
 *   STATE        tutors, posts, user, mine, fSub, openR
 *   TUTORS PAGE  drawChips(), draw()
 *   PRICING      Learner and Meridian Mentor plans
 *   SIGN IN      paintSign(), openSign()    (Supabase email and Google Auth)
 *   TUTOR FORM   openTutor()                (creates a tutor profile)
 *   DOUBTS PAGE  who(), hasBlue(), postHtml(), drawFeed()
 *   MY PAGE      drawMe()
 *   ROUTER       route()                    (hash routes include #dashboard for tutors)
 *
 * Data shapes:
 *   tutor = { n, g, s:[subjects], h, r, x, m, c, me?, blue? }
 *   post  = { id, n, g, sub, t, ago, likes, liked?, rep:[{ n, t }] }
 */
var BT =
  ' <svg width="18" height="18" viewBox="0 0 24 24" role="img" aria-label="Blue tick"><circle cx="12" cy="12" r="11" fill="#1D9BF0"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var tutors = [];
var subjects = ["All"].concat(
  Array.from(
    new Set(
      tutors.reduce(function (a, t) {
        return a.concat(t.s);
      }, []),
    ),
  ),
);
var active = "All",
  query = "",
  tutorState = "",
  tutorCity = "";
var tutorDirectoryRequestId = 0;
var activeTutorProfile = null;
var pendingBookingMentorId = "";
var learnerJourneyTrackerRow = null;
function canMentor(account) { return !!account && ["mentor", "both", "tutor"].indexOf(account.role) >= 0; }
function canLearn(account) { return !!account && ["learner", "both", "student"].indexOf(account.role) >= 0; }
function normalizeRole(role) { return role === "student" ? "learner" : role === "tutor" ? "mentor" : role; }
function accountTypeLabel(role) { return role === "both" ? "Learner + Meridian Mentor" : canMentor({ role: role }) ? "Meridian Mentor" : "Learner"; }
var grid = document.getElementById("grid"),
  chips = document.getElementById("chips");
function ini(n) {
  return n
    .split(" ")
    .map(function (w) {
      return w[0];
    })
    .join("");
}
function publicName(name) {
  var parts = String(name || "Meridian Mentor").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || "Meridian Mentor";
  return parts[0] + " " + parts[parts.length - 1].charAt(0).toUpperCase() + ".";
}
function esc(s) {
  var text = typeof s === "string" || typeof s === "number" || typeof s === "boolean" ? String(s) : "";
  return text.replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
}
function meridianHasPrivateContact(value) {
  var text = String(value || "").toLowerCase();
  var contactText = text.replace(/\s+at\s+/g, "@").replace(/\s+dot\s+/g, ".");
  var numericPhones = contactText.match(/(?:^|[^\d])(\+?\d(?:[\s().-]*\d){9,12})(?!\d)/g) || [];
  var hasNumericPhone = numericPhones.some(function (candidate) { var digits = candidate.replace(/\D/g, "").length; return digits >= 10 && digits <= 13; });
  var spokenDigits = /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[\s,.-]+\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b){9,12}\b/i.test(text);
  return /[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+\s*\.\s*[a-z]{2,}/i.test(contactText)
    || /(?:https?:\/\/|www\.|instagram|telegram|snapchat|discord|whatsapp|facebook|t\.me|@[a-z0-9_]{2,})/i.test(contactText)
    || hasNumericPhone
    || spokenDigits;
}
function meridianContactWarning(value) {
  if (!meridianHasPrivateContact(value)) return false;
  if (user && supabaseClient) supabaseClient.from("reports").insert({ reporter_id: user.id, reported_user_id: user.id, reason: "contact_info", details: "Meridian safety filter blocked content containing possible private contact information.", status: "new" });
  return true;
}
var pendingMeridianReport = null;
async function insertMeridianReport(target, reason, details) {
  return await supabaseClient.from("reports").insert({ reporter_id: user.id, reported_user_id: target.userId || null, post_id: target.postId || null, doubt_id: target.doubtId || null, reason: reason, details: details || null, status: "new" });
}
async function submitMeridianReport(target) {
  if (!user) { openSign(); return; }
  if (target.reason) return await insertMeridianReport(target, target.reason, target.details);
  var dialog = document.getElementById("meridianReportDialog");
  var form = document.getElementById("meridianReportForm");
  var status = document.getElementById("meridianReportStatus");
  var submit = document.getElementById("meridianReportSubmit");
  if (pendingMeridianReport) return;
  form.reset(); status.textContent = ""; submit.disabled = false; submit.textContent = "Send report";
  dialog.showModal();
  return await new Promise(function (resolve) { pendingMeridianReport = { target: target, resolve: resolve }; });
}
document.getElementById("meridianReportForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!pendingMeridianReport || !user) return;
  var reason = document.getElementById("meridianReportReason").value;
  var details = document.getElementById("meridianReportDetails").value.trim();
  var status = document.getElementById("meridianReportStatus");
  var submit = document.getElementById("meridianReportSubmit");
  submit.disabled = true; status.textContent = "Sending privately to the Safety team…";
  var reportDetails = [pendingMeridianReport.target.details, details].filter(Boolean).join(" — ");
  var result = await insertMeridianReport(pendingMeridianReport.target, reason, reportDetails);
  if (result.error) { submit.disabled = false; status.textContent = authErrorText(result.error); return; }
  var resolve = pendingMeridianReport.resolve; pendingMeridianReport = null;
  status.textContent = "Report received. The Safety team will review it and decide whether any action is needed. A report alone does not automatically penalize or block anyone.";
  submit.textContent = "Report received";
  resolve(result);
});
function closeMeridianReportDialog() {
  if (pendingMeridianReport) { pendingMeridianReport.resolve(null); pendingMeridianReport = null; }
  document.getElementById("meridianReportDialog").close();
}
document.getElementById("meridianReportCancel").addEventListener("click", closeMeridianReportDialog);
document.getElementById("meridianReportCancelText").addEventListener("click", closeMeridianReportDialog);
document.getElementById("meridianReportDialog").addEventListener("cancel", function () {
  if (pendingMeridianReport) { pendingMeridianReport.resolve(null); pendingMeridianReport = null; }
});
function drawChips() {
  var academicAreas = ["Maths", "Physics", "Chemistry", "Biology", "JEE", "NEET", "Computer Science", "English", "History", "Accountancy", "Economics", "Other exams"];
  var activityAreas = ["Debate", "MUN", "Public speaking", "Robotics", "Coding", "Olympiads", "Music", "Art", "Theater", "Sports", "Startups", "Chess", "Writing", "Study skills", "Time management", "College and career guidance"];
  var availableAreas = subjects.filter(function (subject) { return subject !== "All"; });
  var academics = academicAreas.slice();
  var activities = activityAreas.slice();
  availableAreas.forEach(function (subject) {
    if (academics.indexOf(subject) < 0 && activities.indexOf(subject) < 0) activities.push(subject);
  });
  var button = function (subject) {
    return '<button type="button" class="chip" aria-pressed="' + (subject === active) + '" data-s="' + esc(subject) + '">' + esc(subject) + '</button>';
  };
  var row = function (label, className, values) {
    var selectedLabel = active !== "All" && values.indexOf(active) > -1 ? ' <span class="chip-group-selection">' + esc(active) + '</span>' : '';
    return '<details class="chip-group ' + className + '"><summary class="chip-group-label"><span>' + label + selectedLabel + '</span><span class="chip-group-count">' + values.length + ' areas <i aria-hidden="true">＋</i></span></summary><div class="chip-row">' + values.map(button).join("") + '</div></details>';
  };
  chips.innerHTML = '<div class="chip-group chip-group-all"><span class="chip-group-label">Browse</span><div class="chip-row">' + button("All") + '</div></div>' +
    row("Academics", "chip-group-academics", academics) +
    row("Skills & activities", "chip-group-activities", activities);
}
function draw() {
  var list = tutors.filter(function (t) {
    var okS = active === "All" || t.s.indexOf(active) > -1;
    var hay = (t.n + " " + t.h + " " + t.s.join(" ") + " " + [t.city, t.state, t.country].filter(Boolean).join(" ")).toLowerCase();
    return okS && hay.indexOf(query.toLowerCase()) > -1 &&
      (!tutorState || t.state === tutorState) && (!tutorCity || t.city === tutorCity);
  });
  var guidance = user && user.guidance;
  list.forEach(function (mentor) {
    mentor.matchScore = 0; mentor.matchReason = "";
    if (!guidance || mentor.me) return;
    var matchedSubjects = (guidance.help_subjects || []).filter(function (subject) { return (mentor.s || []).some(function (area) { return area.toLowerCase() === subject.toLowerCase(); }); });
    var goalText = [guidance.target_exam || "", guidance.goal_decision || ""].join(" ").toLowerCase();
    var goalMatch = goalText && (mentor.s || []).some(function (area) { return goalText.indexOf(area.toLowerCase()) >= 0; });
    var score = matchedSubjects.length * 30 + (goalMatch ? 20 : 0);
    var delta = Number(String(mentor.g || "").replace(/\D/g, "")) - Number(user.grade || 0);
    score += delta === 1 ? 18 : delta === 2 ? 12 : 6;
    if (user.location && mentor.city && user.location.city && mentor.city.toLowerCase() === user.location.city.toLowerCase()) score += 10;
    else if (user.location && mentor.state && user.location.state && mentor.state.toLowerCase() === user.location.state.toLowerCase()) score += 5;
    mentor.matchScore = score;
    mentor.matchReason = matchedSubjects.length ? "Matches your " + matchedSubjects.join(" and ") + " goals" : goalMatch ? "Relevant to your guidance goal" : delta === 1 ? "One class ahead of you" : "A Mentor with relevant experience";
  });
  list.sort(function (a, b) {
    return (b.matchScore || 0) - (a.matchScore || 0) || (b.blue ? 1 : 0) - (a.blue ? 1 : 0);
  });
  var orbitMentors = list.filter(function (mentor) { return mentor.verified && (!mentor.me || canLearn(user)); });
  if (window.MeridianMentorOrbit) window.MeridianMentorOrbit.setMentors(orbitMentors);
  var featured = list.find(function (mentor) { return !mentor.me && mentor.verified; });
  if (!featured && canLearn(user)) featured = list.find(function (mentor) { return mentor.me && mentor.verified; });
  var featuredPanel = document.getElementById("featuredMentorSpotlight");
  if (featuredPanel) {
    if (featured) {
      var featuredIndex = tutors.indexOf(featured);
      featuredPanel.hidden = false;
      if (featuredPanel.dataset.featuredMentor !== String(featured.user_id)) {
        featuredPanel.dataset.featuredMentor = String(featured.user_id);
        featuredPanel.innerHTML = '<div class="featured-mentor-copy"><span class="community-kicker">FEATURED MENTOR</span><h2>' + esc(publicName(featured.n)) + '</h2><p class="featured-mentor-meta">Class ' + esc(String(featured.g || "").replace(/^Class\s*/i, "")) + (featured.s && featured.s.length ? ' · ' + esc(featured.s.slice(0, 3).join(" · ")) : '') + '</p><p>' + esc(featured.h || "Someone a few steps ahead, ready to share what they have learned.") + '</p><div class="featured-mentor-actions"><button type="button" class="btn ghost" data-featured-open="' + featuredIndex + '">Explore journey</button>' + (featured.me ? '' : '<button type="button" class="btn" data-featured-book="' + featuredIndex + '">Book a Bearings call</button>') + '</div></div>' + meridianPaperFrame(featured, [], "featured");
      }
    } else {
      featuredPanel.hidden = true;
      delete featuredPanel.dataset.featuredMentor;
      featuredPanel.innerHTML = "";
    }
  }
  var directoryList = featured ? list.filter(function (mentor) { return mentor !== featured; }) : list;
  document.getElementById("count").textContent = list.length + (list.length === 1 ? " verified Meridian Mentor" : " verified Meridian Mentors");
  if (!list.length) {
    if (featuredPanel) featuredPanel.hidden = true;
    grid.innerHTML = tutors.length
      ? '<div class="empty">No Meridian Mentors match. Try another area or a shorter search.</div>'
      : '<div class="empty">No Journey maps have been approved for discovery yet.</div>';
    return;
  }
  grid.innerHTML = directoryList.length ? directoryList
    .map(function (t) {
      var i = tutors.indexOf(t);
      var insight = guidance && t.matchReason
        ? "A possible fit: " + t.matchReason + "."
        : t.s.length ? "Guidance in " + t.s.slice(0, 2).join(" and ") + ". Explore their Journey map for their own choices and lessons." : "Explore the Journey map to see what this Mentor has learned.";
      return (
        '<article class="card" data-profile-index="' + i + '" tabindex="0" aria-label="View ' + esc(t.me ? t.n : publicName(t.n)) + ' Journey map"><div class="body">' +
        '<div class="av" data-transition-shared="mentor-avatar" aria-hidden="true">' +
        (t.avatarUrl ? '<img src="' + esc(t.avatarUrl) + '" alt="">' : ini(t.n)) +
        "</div>" +
        '<h3><span class="tutor-name">' +
        esc(t.me ? t.n : publicName(t.n)) +
        (t.blue ? BT : "") +
        (t.verified ? ' <span class="verify-badge">Verified</span>' : t.me ? ' <span class="verify-review-state">' + esc(t.verificationStatus || "Not verified") + '</span>' : '') +
        '</span>' + (t.verified && t.available ? '<span class="tutor-online" title="Available"></span>' : '') + '</h3>' +
        '<div class="sub"><span class="mentor-card-grade">' + esc(t.g) + '</span><span class="mentor-card-headline">' + esc(t.h) + '</span>' + ((t.state || t.city) ? '<span class="mentor-card-city">' + esc(t.state || t.city) + '</span>' : '') + '</div>' +
        (!t.me ? '<p class="muted mentor-match-reason mentor-card-insight"><span>WHY THIS GUIDE</span>' + esc(insight) + '</p>' : '') +
        '<div class="tags">' +
        t.s.slice(0, 2)
          .map(function (s) {
            var tagKind = ["Maths", "Physics", "Chemistry", "Biology", "JEE", "NEET", "Computer Science", "English", "History", "Accountancy", "Economics", "Other exams"].indexOf(s) >= 0 ? "tag-academic" : "tag-skill";
            return '<span class="tag ' + tagKind + '">' + esc(s) + "</span>";
          })
          .join("") +
        (t.s.length > 2 ? '<span class="tag tag-more">+' + (t.s.length - 2) + ' more</span>' : '') +
        "</div>" +
        (t.me
          ? '<div class="mentor-booking-cta"><button class="btn ghost" data-edit-tutor-card>Edit profile</button></div>'
          : '<div class="mentor-booking-cta"><button type="button" class="btn ghost mentor-journey-button">View Journey map</button><span>Free · 30 min</span><button class="btn" data-book-mentor="' + esc(t.user_id) + '">Book a Bearings call</button></div>') +
        "</div></article>"
      );
    })
    .join("") : '<div class="empty">Explore the featured Mentor above, or change your filters to see more.</div>';
}
chips.addEventListener("click", function (e) {
  var b = e.target.closest(".chip");
  if (!b) return;
  active = b.dataset.s;
  drawChips();
  draw();
});
document.getElementById("q").addEventListener("input", function (e) {
  query = e.target.value;
  draw();
});
function setLocationOptions(select, values, emptyLabel, selected) {
  if (!select) return;
  select.innerHTML = '<option value="">' + emptyLabel + '</option>' + values.map(function (value) {
    return '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(value) + '</option>';
  }).join("");
}
function drawTutorLocationFilters() {
  var states = Array.from(new Set(tutors.map(function (t) { return t.state; }).filter(Boolean))).sort();
  var cities = Array.from(new Set(tutors.filter(function (t) { return !tutorState || t.state === tutorState; }).map(function (t) { return t.city; }).filter(Boolean))).sort();
  if (states.indexOf(tutorState) < 0) tutorState = "";
  if (cities.indexOf(tutorCity) < 0) tutorCity = "";
  setLocationOptions(document.getElementById("tutorStateFilter"), states, "Any state", tutorState);
  setLocationOptions(document.getElementById("tutorCityFilter"), cities, "Any city", tutorCity);
}
document.getElementById("tutorStateFilter").addEventListener("change", function (event) {
  tutorState = event.target.value;
  tutorCity = "";
  drawTutorLocationFilters();
  draw();
});
document.getElementById("tutorCityFilter").addEventListener("change", function (event) {
  tutorCity = event.target.value;
  draw();
});
grid.addEventListener("click", async function (e) {
  var retryDirectory = e.target.closest("[data-retry-tutor-directory]");
  if (retryDirectory) { e.stopPropagation(); loadTutorDirectory(); return; }
  if (e.target.closest("[data-edit-tutor-card]")) { e.stopPropagation(); openTutor(); return; }
  var book = e.target.closest("[data-book-mentor]");
  if (book) {
    e.stopPropagation();
    if (!user) { openSign(); return; }
    if (!canLearn(user)) { document.getElementById("count").textContent = "Switch to Learner or Both to book a Meridian Mentor."; return; }
    startMentorBooking(tutors[Number(book.closest("[data-profile-index]").dataset.profileIndex)]);
    return;
  }
  var card = e.target.closest("[data-profile-index]");
  if (card) showTutorProfile(tutors[Number(card.dataset.profileIndex)]);
});
grid.addEventListener("keydown", function (e) {
  var card = e.target.closest("[data-profile-index]");
  if (!card || e.target.closest("button")) return;
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showTutorProfile(tutors[Number(card.dataset.profileIndex)]); }
});
document.getElementById("featuredMentorSpotlight").addEventListener("click", function (event) {
  var open = event.target.closest("[data-featured-open]");
  var book = event.target.closest("[data-featured-book]");
  if (open) showTutorProfile(tutors[Number(open.dataset.featuredOpen)]);
  if (book) {
    var mentor = tutors[Number(book.dataset.featuredBook)];
    if (!user) { openSign(); return; }
    if (!canLearn(user)) { document.getElementById("count").textContent = "Switch to Learner or Both to book a Meridian Mentor."; return; }
    startMentorBooking(mentor);
  }
});

function meridianPaperFrame(tutor, journey, size) {
  var stages = (journey || []).slice(0, 3);
  var locationLine = [tutor.city, tutor.state].filter(Boolean).join(", ");
  var areas = (tutor.s || []).slice(0, 2).join(" · ") || "Guidance from experience";
  var grade = String(tutor.g || "").replace(/^Class\s*/i, "");
  var summary = tutor.h || (stages.length ? [stages[0].stage, stages[0].choice, stages[0].why].filter(Boolean).join(" — ") : "A path shaped by real experience, shared to help the next learner find their bearings.");
  var page = new URL("assets/threeui-3d-paper/meridian-paper.html", document.baseURI);
  page.search = new URLSearchParams({
    heading: "MENTOR JOURNEY",
    subheading: grade ? "CLASS " + grade + " · A FEW STEPS AHEAD" : "A FEW STEPS AHEAD",
    name: publicName(tutor.n),
    line1: "MERIDIAN MENTOR",
    line2: grade ? "CLASS " + grade : "JOURNEY MAP",
    line3: areas,
    certificate: stages.length ? "JOURNEY MAP · " + stages.length + " STAGES" : "JOURNEY MAP · MERIDIAN MENTOR",
    description: summary,
    footer: "MERIDIAN",
    footerNote: "MENTOR JOURNEY" + (locationLine ? " · " + locationLine : "")
  }).toString();
  return '<div class="meridian-paper meridian-paper-' + (size || "profile") + '"><iframe title="Interactive Meridian Mentor journey card" loading="lazy" scrolling="no" sandbox="allow-scripts" data-meridian-paper data-paper-src="' + esc(page.href) + '" src="' + esc(page.href) + '"></iframe><span class="meridian-paper-hint">Drag to explore · Hover to light</span></div>';
}

async function showTutorProfile(tutor) {
  if (!tutor) return;
  activeTutorProfile = tutor;
  var card = document.querySelector('[data-profile-index="' + tutors.indexOf(tutor) + '"]');
  var sourceAvatar = card && card.querySelector('[data-transition-shared="mentor-avatar"]');
  meridianPendingSharedTransition = sourceAvatar ? { key: "mentor-avatar", source: sourceAvatar } : null;
  if (location.hash !== "#profile") location.hash = "profile";
  else route();
}
async function loadMentorAchievementShowcase(tutor, target) {
  if (!target || !tutor) return;
  var result = tutor.me
    ? await supabaseClient.from("mentor_achievements").select("id,category,title,issuer,achievement_year,public_summary,public_evidence_path,status").eq("user_id", tutor.user_id).order("created_at", { ascending: false })
    : await supabaseClient.rpc("get_peer_public_mentor_achievements", { p_user_id: tutor.user_id });
  if (result.error) { target.innerHTML = '<p class="muted">Achievement highlights will appear here when available.</p>'; return; }
  var rows = (result.data || []).filter(function (row) { return tutor.me || row.status === undefined || row.status === "approved"; });
  if (!rows.length) { target.innerHTML = '<p class="muted">No approved achievements shared yet.</p>'; return; }
  var cards = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i], copyLink = "";
    if (row.status === "approved" || !tutor.me) {
      if (row.public_evidence_path) {
        var signed = await supabaseClient.storage.from("mentor-achievements").createSignedUrl(row.public_evidence_path, 600);
        if (!signed.error) copyLink = '<a class="btn ghost achievement-copy-link" target="_blank" rel="noopener" href="' + esc(signed.data.signedUrl) + '">View approved copy</a>';
      }
    }
    cards.push('<article class="mentor-achievement-item"><div><span class="achievement-category">' + esc(row.category) + '</span><h4>' + esc(row.title) + '</h4><p class="muted">' + esc([row.issuer, row.achievement_year].filter(Boolean).join(" · ")) + '</p><p>' + esc(row.public_summary) + '</p>' + (tutor.me ? '<span class="achievement-status">' + esc(achievementStatusLabel(row.status)) + '</span>' : '') + '</div>' + copyLink + '</article>');
  }
  target.innerHTML = cards.join("");
}
function renderTutorAbout(tutor, content) {
  content.innerHTML = '<h3>About</h3><p>' + esc(tutor.h || 'Meridian Mentor') + '</p><p class="muted">' + (tutor.me ? 'School: ' + esc(tutor.school || '—') + '<br>' : '') + 'Location: ' + esc([tutor.city, tutor.state, tutor.country].filter(Boolean).join(', ') || '—') + '</p><div id="mentorProfileDetails"><p class="muted">Loading guidance background…</p></div><section class="mentor-achievement-showcase"><div class="achievement-section-heading"><div><h3>Achievements and credentials</h3><p class="muted">Reviewed highlights that show experience and milestones.</p></div>' + (tutor.me ? '<button type="button" class="btn ghost" data-achievement-manager>Manage achievements</button>' : '') + '</div><div id="publicMentorAchievements"><p class="muted">Loading achievements…</p></div></section>';
  var manage = content.querySelector("[data-achievement-manager]");
  if (manage) manage.remove();
  loadMentorProfileDetails(tutor, document.getElementById("mentorProfileDetails"));
  loadMentorAchievementShowcase(tutor, document.getElementById("publicMentorAchievements"));
}
function meridianJourneySection(tutor, journey) {
  var firstStage = journey && journey[0];
  var currentTitle = firstStage ? firstStage.stage : "Journey not shared yet";
  var currentDetail = firstStage ? (firstStage.choice || firstStage.why || "A milestone in this Mentor’s path.") : "This Mentor has not added journey milestones yet.";
  var stageCount = journey && journey.length || 0;
  var timeline = journey && journey.length
    ? '<ol data-journey-story>' + journey.map(function (stage, index) { return '<li data-journey-stage data-journey-index="' + index + '"><div class="journey-year">' + esc(stage.stage_year) + '</div><div><b>' + esc(stage.stage) + '</b><p>' + esc(stage.choice) + '</p><p class="muted">' + esc(stage.why) + '</p></div></li>'; }).join("") + '</ol>'
    : '<ol data-journey-story class="journey-story-empty"><li data-journey-stage data-journey-index="0"><p class="muted">Journey stages have not been shared yet.</p></li></ol>';
  var currentStage = '<div class="mentor-journey-current" data-journey-current data-current-index="0" aria-live="polite"><span data-current-count>CURRENT BEARING · ' + (stageCount ? '01 / ' + String(stageCount).padStart(2, "0") : '—') + '</span><b data-current-title>' + esc(currentTitle) + '</b><p data-current-detail>' + esc(currentDetail) + '</p></div>';
  return '<section class="mentor-journey"><div class="mentor-journey-heading"><span>THE ROAD SO FAR</span><h3>Journey map</h3><p>Follow the stages that shaped this Mentor’s experience.</p></div><div class="mentor-journey-story"><div class="mentor-journey-map">' + meridianPaperFrame(tutor, journey || [], "profile") + currentStage + '</div>' + timeline + '</div></section>';
}
async function loadMentorProfileDetails(tutor, target) {
  if (!tutor || !target) return;
  var queries = tutor.me ? [
    supabaseClient.from("tutor_profiles").select("guidance_strengths,guidance_goals,guidance_exams,guidance_languages,board,city_tier,study_style,advises_best,advises_not,lessons_learned").eq("user_id", tutor.user_id).maybeSingle(),
    supabaseClient.from("meridian_mentor_journey").select("stage_year,stage,choice,why,completed_at").eq("user_id", tutor.user_id).order("position"),
    supabaseClient.from("meridian_mentor_results").select("id,exam,score_low,score_high,score_unit,result_year,safe_summary,status").eq("user_id", tutor.user_id).order("result_year", { ascending: false }),
  ] : [
    supabaseClient.rpc("meridian_public_profile_details", { p_user_id: tutor.user_id }),
    supabaseClient.rpc("meridian_public_journey", { p_user_id: tutor.user_id }),
    supabaseClient.rpc("meridian_public_results", { p_user_id: tutor.user_id }),
  ];
  var results = await Promise.all(queries), details = results[0].data && (Array.isArray(results[0].data) ? results[0].data[0] : results[0].data), journey = results[1].data || [], scores = results[2].data || [];
  if (results[0].error && /permission denied|does not exist|could not find/i.test(authErrorText(results[0].error))) {
    target.innerHTML = meridianJourneySection(tutor, []) + '<p class="muted">Guidance background appears here after the Meridian profile migration is applied.</p>'; return;
  }
  var parts = [];
  if (details) {
    var chips = function (title, values) { return values && values.length ? '<div class="mentor-detail-group"><b>' + title + '</b><div class="tags">' + values.map(function (value) { return '<span class="tag">' + esc(value) + '</span>'; }).join("") + '</div></div>' : ''; };
    parts.push('<section class="mentor-guidance-details"><h3>Guidance background</h3>' + chips("Strongest areas", details.guidance_strengths) + chips("Goals", (details.guidance_goals || []).map(function (value) { var choice = learnerGoalDecisionChoices.find(function (item) { return item[0] === value; }); return choice ? choice[1] : value; })) + chips("Exams", details.guidance_exams) + chips("Languages", details.guidance_languages) + '<dl class="mentor-detail-list">' + (details.board ? '<div><dt>Board</dt><dd>' + esc(details.board) + '</dd></div>' : '') + (details.study_style ? '<div><dt>Study style</dt><dd>' + esc(details.study_style.replaceAll("_", " ")) + '</dd></div>' : '') + (details.advises_best ? '<div><dt>Best guidance for</dt><dd>' + esc(details.advises_best) + '</dd></div>' : '') + (details.advises_not ? '<div><dt>When another guide may fit better</dt><dd>' + esc(details.advises_not) + '</dd></div>' : '') + (details.lessons_learned ? '<div><dt>A lesson from the journey</dt><dd>' + esc(details.lessons_learned) + '</dd></div>' : '') + '</dl></section>');
  }
  parts.push(meridianJourneySection(tutor, journey));
  if (scores.length) parts.push('<section class="mentor-results"><h3>Exam results</h3><div class="mentor-results-grid">' + scores.map(function (row) { var visible = tutor.me || row.status === undefined || row.status === "approved"; return visible ? '<article class="mentor-result-card"><span>' + esc(row.exam) + ' · ' + esc(row.result_year) + '</span><b>' + (row.score_low === row.score_high ? esc(row.score_low) : esc(row.score_low) + '–' + esc(row.score_high)) + ' ' + esc(row.score_unit.replaceAll("_", " ")) + '</b><p>' + esc(row.safe_summary) + '</p>' + (tutor.me && row.status !== "approved" ? '<small class="muted">' + esc(row.status === "rejected" ? "Needs changes" : "Private · waiting for review") + '</small>' : '') + '</article>' : ''; }).join("") + '</div></section>');
  target.innerHTML = parts.join("") || '<p class="muted">This guide has not added their background yet.</p>';
}
function enableProfileImageView(element, imageUrl, label) {
  if (!element || !imageUrl) return;
  element.dataset.profileImageView = imageUrl;
  element.setAttribute("role", "button");
  element.setAttribute("tabindex", "0");
  element.setAttribute("aria-label", "View full-size " + label);
  element.title = "View full-size " + label;
}
function openProfileImageViewer(imageUrl, label) {
  if (!imageUrl) return;
  var viewer = document.getElementById("profileImageViewer");
  if (!viewer) {
    viewer = document.createElement("dialog");
    viewer.id = "profileImageViewer";
    viewer.className = "profile-image-viewer";
    viewer.innerHTML = '<div class="profile-image-viewer-bar"><b class="profile-image-viewer-title"></b><button type="button" class="profile-image-viewer-close" aria-label="Close image">×</button></div><img class="profile-image-viewer-img" alt="">';
    document.body.appendChild(viewer);
    viewer.querySelector(".profile-image-viewer-close").onclick = function () { viewer.close(); };
    viewer.addEventListener("click", function (event) { if (event.target === viewer) viewer.close(); });
  }
  viewer.querySelector(".profile-image-viewer-title").textContent = label;
  var image = viewer.querySelector(".profile-image-viewer-img");
  image.src = imageUrl;
  image.alt = label;
  if (!viewer.open) viewer.showModal();
}
document.addEventListener("click", function (event) {
  var image = event.target.closest && event.target.closest("[data-profile-image-view]");
  if (image) openProfileImageViewer(image.dataset.profileImageView, image.title || "Profile image");
});
document.addEventListener("keydown", function (event) {
  if (event.key !== "Enter" && event.key !== " ") return;
  var image = event.target.closest && event.target.closest("[data-profile-image-view]");
  if (image) { event.preventDefault(); openProfileImageViewer(image.dataset.profileImageView, image.title || "Profile image"); }
});
function renderTutorProfilePage() {
  var tutor = activeTutorProfile;
  var root = document.getElementById("tutorProfileContent");
  if (!tutor || !root) return;
  var locationText = (tutor.me ? [tutor.school, tutor.city, tutor.state, tutor.country] : [tutor.city, tutor.state, tutor.country]).filter(Boolean).join(" · ");
  root.innerHTML = '<button type="button" class="btn ghost profile-back" id="profileBack">← Back to Meridian Mentors</button><div class="profile-cover" id="profileCover"></div><section class="profile-head"><div class="av" id="profileAvatar" data-transition-shared="mentor-avatar">' + (tutor.avatarUrl ? '<img src="' + esc(tutor.avatarUrl) + '" alt="">' : esc(ini(publicName(tutor.n)))) + '</div><h2>' + esc(tutor.me ? tutor.n : publicName(tutor.n)) + (tutor.verified ? ' <span class="verify-badge">Journey map verified</span>' : tutor.me ? ' <span class="verify-review-state">' + esc(tutor.verificationStatus || "Not verified") + '</span>' : '') + '</h2><div class="profile-meta">Class ' + esc(String(tutor.g || "").replace(/^Class\s*/i, "")) + ' · ' + esc(locationText) + '</div><p>' + esc(tutor.h) + '</p><div class="tags">' + tutor.s.map(function (subject) { return '<span class="tag">' + esc(subject) + '</span>'; }).join("") + '</div><div class="profile-social" id="profileSocialStats"><span>Loading followers…</span></div><button class="btn" id="profileBook">' + (tutor.me ? 'Edit mentor profile' : 'Book a Bearings call') + '</button>' + (tutor.me ? '<div class="profile-appearance"><label class="btn ghost">Change profile photo<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-image="avatar"></label><label class="btn ghost">Change banner<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-image="banner"></label></div>' : '') + '</section><div class="profile-tabs"><button class="btn ghost" data-profile-tab="about" aria-pressed="true">About</button><button class="btn ghost" data-profile-tab="answers" aria-pressed="false">Guidance</button></div><div class="profile-content" id="profileContent"></div>';
  root.querySelectorAll(".profile-appearance").forEach(function (controls) { controls.remove(); });
  if (!tutor.me) {
    var reportButton = document.createElement("button");
    reportButton.type = "button"; reportButton.className = "btn ghost"; reportButton.textContent = "Report profile";
    reportButton.addEventListener("click", function () { submitMeridianReport({ userId: tutor.user_id }); });
    root.querySelector(".profile-head").appendChild(reportButton);
    var blockButton = document.createElement("button");
    blockButton.type = "button"; blockButton.className = "btn ghost"; blockButton.textContent = "Block profile";
    blockButton.addEventListener("click", async function () {
      if (!user) { openSign(); return; }
      if (!window.confirm("Block this Meridian account? They will not be able to book you or message you in a session.")) return;
      var blocked = await supabaseClient.from("meridian_user_blocks").insert({ blocker_id: user.id, blocked_id: tutor.user_id });
      if (blocked.error) window.alert(/duplicate key/i.test(blocked.error.message) ? "This account is already blocked." : authErrorText(blocked.error));
      else blockButton.textContent = "Profile blocked";
    });
    root.querySelector(".profile-head").appendChild(blockButton);
  }
  renderTutorAbout(tutor, document.getElementById("profileContent"));
  var cover = document.getElementById("profileCover");
  if (tutor.bannerUrl) cover.style.backgroundImage = 'url("' + tutor.bannerUrl.replace(/["\\\\]/g, "") + '")';
  enableProfileImageView(cover, tutor.bannerUrl, "profile banner");
  enableProfileImageView(document.getElementById("profileAvatar"), tutor.avatarUrl, "profile photo");
  loadProfileSocial(tutor);
  if (user && tutor.verified && supabaseClient) {
    supabaseClient.rpc("meridian_mentor_rating", { p_mentor_id: tutor.user_id }).then(function (rating) {
      if (rating.error || !rating.data || !rating.data.length || rating.data[0].rating === null) return;
      var badge = document.createElement("p"); badge.className = "profile-rating muted";
      badge.textContent = "★ " + rating.data[0].rating + " · " + rating.data[0].review_count + " learner reviews";
      var profileMeta = root.querySelector(".profile-meta"); if (profileMeta) profileMeta.after(badge);
    });
  }
  root.querySelectorAll("[data-profile-image]").forEach(function (input) {
    input.onchange = async function () { if (input.files[0]) await uploadProfileImage(input.files[0], input.dataset.profileImage); };
  });
  document.getElementById("profileBack").onclick = function () { location.hash = "home"; };
  document.getElementById("profileBook").onclick = async function () {
    if (tutor.me) { location.hash = "settings"; return; }
    if (!user) { openSign(); return; }
    if (!canLearn(user)) { document.getElementById("profileContent").textContent = "Switch to Learner or Both to book a Bearings call."; return; }
    startMentorBooking(tutor);
  };
  var socialRoot = document.getElementById("profileSocialStats");
  socialRoot.onclick = async function (event) {
    var followButton = event.target.closest("[data-follow-profile]");
    if (!followButton) return;
    if (!user) { openSign(); return; }
    followButton.disabled = true;
    var action = followButton.dataset.following === "true" ? supabaseClient.from("follows").delete().eq("follower_id", user.id).eq("following_id", tutor.user_id) : supabaseClient.from("follows").insert({ follower_id: user.id, following_id: tutor.user_id });
    var result = await action;
    if (result.error) { followButton.disabled = false; window.alert(authErrorText(result.error)); return; }
    loadProfileSocial(tutor);
  };
  root.querySelectorAll("[data-profile-tab]").forEach(function (button) {
    button.onclick = async function () {
      root.querySelectorAll("[data-profile-tab]").forEach(function (tab) { tab.setAttribute("aria-pressed", String(tab === button)); });
      var content = document.getElementById("profileContent");
      if (button.dataset.profileTab === "about") {
        renderTutorAbout(tutor, content);
        return;
      }
      content.innerHTML = '<div class="local-loading">Loading answers…</div>';
      var result = await supabaseClient.from("answers").select("content, created_at, doubts(title, subject)").eq("author_id", tutor.user_id).order("created_at", { ascending: false }).limit(10);
      if (result.error) { content.innerHTML = '<p class="muted">Answers are unavailable right now.</p>'; return; }
      content.innerHTML = (result.data || []).length ? '<h3>Recent answers</h3>' + result.data.map(function (answer) { var doubt = Array.isArray(answer.doubts) ? answer.doubts[0] : answer.doubts || {}; return '<article class="box"><b>' + esc(doubt.subject || 'Answer') + '</b><p>' + esc(answer.content || '') + '</p>' + (doubt.title ? '<p class="muted">On: ' + esc(doubt.title) + '</p>' : '') + '</article>'; }).join("") : '<p class="muted">No answers yet.</p>';
    };
  });
}
async function loadProfileSocial(tutor) {
  var target = document.getElementById("profileSocialStats");
  if (!target || !tutor) return;
  var queries = [
    supabaseClient.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", tutor.user_id),
    supabaseClient.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", tutor.user_id),
  ];
  if (user && user.id !== tutor.user_id) queries.push(supabaseClient.from("follows").select("following_id").eq("follower_id", user.id).eq("following_id", tutor.user_id).maybeSingle());
  var results = await Promise.all(queries);
  if (results[0].error || results[1].error) { target.innerHTML = '<span>Followers unavailable</span>'; return; }
  var following = !!(user && user.id !== tutor.user_id && results[2] && results[2].data);
  target.innerHTML = '<span><b>' + (results[0].count || 0) + '</b> followers</span><span><b>' + (results[1].count || 0) + '</b> following</span>' + (user && user.id !== tutor.user_id ? '<button type="button" class="btn ghost" data-follow-profile data-following="' + following + '">' + (following ? 'Following' : 'Follow') + '</button>' : '');
}
async function optimizeMeridianImage(file, maxDimension) {
  if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type) || typeof window.createImageBitmap !== "function") return file;
  var bitmap;
  try { bitmap = await window.createImageBitmap(file); } catch (_imageDecodeError) { return file; }
  var longest = Math.max(bitmap.width, bitmap.height), needsResize = longest > maxDimension, needsCompression = file.size > 600 * 1024;
  if (!needsResize && !needsCompression) { bitmap.close(); return file; }
  var ratio = Math.min(1, maxDimension / longest), width = Math.max(1, Math.round(bitmap.width * ratio)), height = Math.max(1, Math.round(bitmap.height * ratio));
  var canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  var context = canvas.getContext("2d", { alpha: true });
  if (!context) { bitmap.close(); return file; }
  context.drawImage(bitmap, 0, 0, width, height); bitmap.close();
  var blob;
  try { blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/webp", 0.88); }); } catch (_imageEncodeError) { return file; }
  canvas.width = 1; canvas.height = 1;
  if (!blob || blob.size >= file.size) return file;
  var baseName = file.name.replace(/\.[^.]+$/, "") || "meridian-image";
  return new File([blob], baseName + ".webp", { type: "image/webp", lastModified: file.lastModified || Date.now() });
}
function profileMediaPathFromUrl(url) {
  try {
    var pathname = new URL(url).pathname, marker = "/storage/v1/object/public/profile-media/", index = pathname.indexOf(marker);
    return index < 0 ? "" : decodeURIComponent(pathname.slice(index + marker.length));
  } catch (_invalidProfileMediaUrl) { return ""; }
}
async function uploadProfileImage(file, kind) {
  if (!user || !supabaseClient) return;
  var allowed = ["image/jpeg", "image/png", "image/webp"];
  if (allowed.indexOf(file.type) < 0 || file.size > 5 * 1024 * 1024) { window.alert("Choose a JPG, PNG, or WebP image under 5 MB."); return; }
  var previousUrl = kind === "avatar" ? user.avatarUrl : user.bannerUrl;
  var optimizedFile = await optimizeMeridianImage(file, kind === "avatar" ? 1200 : 2000);
  var ext = optimizedFile.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "webp";
  var path = user.id + "/" + kind + "-" + Date.now() + "." + ext;
  var upload = await supabaseClient.storage.from("profile-media").upload(path, optimizedFile, { contentType: optimizedFile.type, upsert: false });
  if (upload.error) { window.alert(authErrorText(upload.error) + " — run the Meridian profile media migration first."); return; }
  var url = supabaseClient.storage.from("profile-media").getPublicUrl(path).data.publicUrl;
  var field = kind === "avatar" ? "avatar_url" : "profile_banner_url";
  var update = await supabaseClient.from("profiles").update({ [field]: url }).eq("id", user.id);
  if (update.error) { await supabaseClient.storage.from("profile-media").remove([path]); window.alert(authErrorText(update.error)); return; }
  var previousPath = profileMediaPathFromUrl(previousUrl);
  if (previousPath && previousPath !== path) await supabaseClient.storage.from("profile-media").remove([previousPath]);
  if (kind === "avatar") user.avatarUrl = url; else user.bannerUrl = url;
  if (activeTutorProfile && activeTutorProfile.user_id === user.id) {
    if (kind === "avatar") activeTutorProfile.avatarUrl = url; else activeTutorProfile.bannerUrl = url;
    renderTutorProfilePage();
  }
  if (curRoute === "me") drawMe();
  var ownTutor = tutors.find(function (tutor) { return tutor.user_id === user.id; });
  if (ownTutor) { if (kind === "avatar") ownTutor.avatarUrl = url; else ownTutor.bannerUrl = url; draw(); }
}

function withTutorDirectoryTimeout(promise, label) {
  var timer;
  return Promise.race([
    promise,
    new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error(label + " took too long. Check your connection and try again.")); }, 20000);
    }),
  ]).finally(function () { clearTimeout(timer); });
}
async function loadTutorDirectory() {
  var requestId = ++tutorDirectoryRequestId;
  var mentorGrid = document.getElementById("grid"), mentorCount = document.getElementById("count");
  function showDirectoryError(error) {
    if (requestId !== tutorDirectoryRequestId) return;
    var message = authErrorText(error);
    if (mentorCount) mentorCount.textContent = "Meridian Mentors could not load";
    if (mentorGrid) mentorGrid.innerHTML = '<div class="empty"><p>' + esc(message) + '</p><button type="button" class="btn ghost" data-retry-tutor-directory>Try again</button></div>';
  }
  if (!supabaseClient || !user) {
    if (mentorGrid) mentorGrid.innerHTML = '<div class="empty">Sign in to find Meridian Mentors.</div>';
    if (mentorCount) mentorCount.textContent = "";
    return;
  }
  if (mentorGrid && location.hash.replace(/^#/, "") === "home") mentorGrid.innerHTML = '<div class="local-loading">Finding Meridian Mentors…</div>';
  if (mentorCount) mentorCount.textContent = "Loading Journey maps…";
  try {
  var result = await withTutorDirectoryTimeout(supabaseClient.rpc("get_verified_tutor_directory", { p_state: null, p_city: null }), "Loading the Mentor directory");
  if (requestId !== tutorDirectoryRequestId) return;
  if (result.error) { showDirectoryError(result.error); return; }
  tutors = (result.data || []).map(function (row) {
    return {
      user_id: row.user_id,
      n: row.display_name || "Meridian Mentor",
      g: row.grade ? "Class " + row.grade : "Learner · Meridian Mentor",
      s: row.subjects || [],
      h: row.headline || "Meridian Mentor",
      school: row.school || "",
      city: row.city || "",
      state: row.state || "",
      country: row.country || "",
      verified: !!row.verified,
      available: !!row.is_available,
      c: "#2B4EFF",
      me: row.user_id === user.id,
    };
  });
  if (tutors.length) {
    var directoryIds = tutors.map(function (tutor) { return tutor.user_id; });
    var directoryMeta = await withTutorDirectoryTimeout(Promise.all([
      supabaseClient.from("profiles").select("id, avatar_url, profile_banner_url").in("id", directoryIds),
      supabaseClient.from("follows").select("follower_id, following_id").or("follower_id.in.(" + directoryIds.join(",") + "),following_id.in.(" + directoryIds.join(",") + ")"),
      supabaseClient.from("tutor_profiles").select("user_id,session_price_inr").in("user_id", directoryIds),
    ]), "Loading Mentor profile details");
    if (requestId !== tutorDirectoryRequestId) return;
    var metaError = directoryMeta.find(function (item) { return item.error; });
    if (metaError) { showDirectoryError(metaError.error); return; }
    var mediaByUser = {}, followerCounts = {}, followingCounts = {}, pricesByUser = {};
    (directoryMeta[0].data || []).forEach(function (profile) { mediaByUser[profile.id] = profile; });
    (directoryMeta[1].data || []).forEach(function (follow) {
      followerCounts[follow.following_id] = (followerCounts[follow.following_id] || 0) + 1;
      followingCounts[follow.follower_id] = (followingCounts[follow.follower_id] || 0) + 1;
    });
    (directoryMeta[2].data || []).forEach(function (row) { pricesByUser[row.user_id] = 0; });
    tutors.forEach(function (tutor) { var media = mediaByUser[tutor.user_id] || {}; tutor.avatarUrl = media.avatar_url || ""; tutor.bannerUrl = media.profile_banner_url || ""; tutor.sessionPrice = 0; tutor.followerCount = followerCounts[tutor.user_id] || 0; tutor.followingCount = followingCounts[tutor.user_id] || 0; });
  }
  if (canMentor(user) && !tutors.some(function (tutor) { return tutor.user_id === user.id; })) {
    var ownResults = await withTutorDirectoryTimeout(Promise.all([
      supabaseClient.from("tutor_profiles").select("user_id, headline, subjects, is_available, session_price_inr").eq("user_id", user.id).maybeSingle(),
      supabaseClient.from("tutor_verification_requests").select("status").eq("user_id", user.id).order("submitted_at", { ascending: false }).limit(1),
    ]), "Loading your Mentor profile");
    if (requestId !== tutorDirectoryRequestId) return;
    var ownError = ownResults.find(function (item) { return item.error; });
    if (ownError) { showDirectoryError(ownError.error); return; }
    var own = ownResults[0].data;
    if (own) {
      var ownStatus = (ownResults[1].data || [])[0],
        statusLabel = ownStatus && ownStatus.status === "pending" ? "Pending review" : ownStatus && ownStatus.status === "rejected" ? "Needs resubmission" : "Not verified";
      tutors.push({
        user_id: own.user_id, n: user.n, g: user.grade ? "Class " + user.grade : "Learner · Meridian Mentor",
        s: own.subjects || [], h: own.headline || "Meridian Mentor",
        school: user.location && user.location.school || "", city: user.location && user.location.city || "",
        state: user.location && user.location.state || "", country: user.location && user.location.country || "",
        verified: !!(ownStatus && ownStatus.status === "verified"), verificationStatus: statusLabel,
        available: !!own.is_available, sessionPrice: 0, c: "#2B4EFF", me: true,
        avatarUrl: user.avatarUrl || "", bannerUrl: user.bannerUrl || "",
      });
    }
  }
  subjects = ["All"].concat(
    Array.from(new Set(tutors.reduce(function (all, tutor) {
      return all.concat(tutor.s);
    }, []))),
  );
  drawChips();
  drawTutorLocationFilters();
  draw();
  loadMeridianMatches();
  } catch (error) {
    showDirectoryError(error);
  }
}

async function loadMeridianMatches() {
  var panel = document.getElementById("matchedMentors"), target = document.getElementById("matchedMentorList");
  if (!panel || !target || !user || !user.guidance || !supabaseClient) { if (panel) panel.hidden = true; return; }
  panel.hidden = false;
  target.innerHTML = '<div class="local-loading">Finding guides for your next step…</div>';
  // Matching weights are enforced by the database so clients cannot alter rankings.
  var response = await supabaseClient.rpc("meridian_match_candidates");
  if (response.error) {
    panel.hidden = true;
    if (!/permission denied|does not exist|could not find/i.test(authErrorText(response.error))) console.warn("Meridian matching is unavailable:", response.error.message);
    return;
  }
  var candidates = (response.data || []).map(function (row) {
    return { result: row, mentor: tutors.find(function (item) { return item.user_id === row.mentor_id; }) };
  }).filter(function (row) { return !!row.mentor; });
  if (!candidates.length) { panel.hidden = true; return; }
  target.innerHTML = candidates.map(function (item) {
    var mentor = item.mentor, result = item.result;
    return '<article class="meridian-match-card"><div class="meridian-match-person">' + (mentor.avatarUrl ? '<img src="' + esc(mentor.avatarUrl) + '" alt="" loading="lazy">' : '<span>' + esc(ini(publicName(mentor.n))) + '</span>') + '<div><h3>' + esc(publicName(mentor.n)) + '</h3><p class="muted">Class ' + esc(String(mentor.g || "").replace(/^Class\s*/i, "")) + ' · ' + esc([mentor.city, mentor.state].filter(Boolean).join(", ")) + '</p></div></div><p>' + esc(result.why_matched || "A verified guide for the stage you are working through.") + '</p>' + (result.rating !== null && result.rating !== undefined ? '<div class="meridian-match-rating">★ ' + esc(Number(result.rating).toFixed(1)) + ' <span class="muted">(' + esc(result.review_count) + ' reviews)</span></div>' : '') + '<div class="meridian-match-actions"><button type="button" class="btn ghost" data-match-open="' + esc(mentor.user_id) + '">View journey</button><button type="button" class="btn" data-match-book="' + esc(mentor.user_id) + '">Book a Bearings call</button></div></article>';
  }).join("");
  target.onclick = async function (event) {
    var button = event.target.closest("[data-match-open],[data-match-book]");
    if (!button) return;
    var mentorId = button.dataset.matchOpen || button.dataset.matchBook;
    var mentor = tutors.find(function (item) { return item.user_id === mentorId; });
    if (!mentor) return;
    button.disabled = true;
    await supabaseClient.rpc("meridian_log_match_event", { p_mentor_id: mentorId, p_event: "clicked" });
    button.disabled = false;
    if (button.hasAttribute("data-match-open")) showTutorProfile(mentor);
    else if (!canLearn(user)) window.alert("Switch to Learner or Both to book a guide.");
    else startMentorBooking(mentor);
  };
}

drawChips();
draw();
var mobileFilterToggle = document.getElementById("mobileFilterToggle");
if (mobileFilterToggle) mobileFilterToggle.addEventListener("click", function () {
  var filters = document.getElementById("mobileDiscoveryFilters");
  var open = !filters.classList.contains("is-open");
  filters.classList.toggle("is-open", open);
  mobileFilterToggle.setAttribute("aria-expanded", String(open));
  mobileFilterToggle.querySelector("span:first-child").textContent = open ? "Close filters" : "Filters";
  mobileFilterToggle.querySelector(".mobile-filter-indicator").textContent = open ? "−" : "＋";
});

var dlg = document.getElementById("dlg"),
  dbody = document.getElementById("dbody");

var user = null,
  gs = document.getElementById("gsign"),
  supabaseClient = null,
  onboardingOpen = false,
  signingOutInApp = false,
  passwordRecoveryPending = false;
var isVerificationAdmin = false;
var studentEntryPending = true;
var activeWorkspace = "learner";
var meridianNotificationDialog = document.getElementById("meridianNotificationDialog");
async function refreshMeridianNotificationCount() {
  var badge = document.getElementById("meridianNotificationCount");
  if (!badge || !user || !supabaseClient) { if (badge) badge.textContent = ""; return; }
  var result = await supabaseClient.from("meridian_notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null);
  badge.textContent = result.error || !result.count ? "" : String(Math.min(result.count, 99));
}
async function loadMeridianNotifications() {
  var list = document.getElementById("meridianNotificationList");
  if (!list || !user || !supabaseClient) return;
  list.innerHTML = '<div class="local-loading">Loading your updates…</div>';
  var result = await supabaseClient.from("meridian_notifications").select("id,type,title,message,created_at,read_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
  if (result.error) { list.innerHTML = '<div class="community-empty">Notifications are unavailable. Run the latest Meridian database migration.</div>'; return; }
  await refreshMeridianNotificationCount();
  if (!result.data || !result.data.length) { list.innerHTML = '<div class="community-empty">You’re all caught up. Booking updates will appear here.</div>'; return; }
  list.innerHTML = result.data.map(function (item) {
    return '<button type="button" class="meridian-notification-item' + (item.read_at ? '' : ' unread') + '" data-meridian-notification="' + esc(item.id) + '" data-notification-type="' + esc(item.type) + '"><b>' + esc(item.title || "Meridian update") + '</b><span>' + esc(item.message || "Open Bearings calls for details.") + '</span><span>' + esc(relativeTime(item.created_at)) + '</span></button>';
  }).join("");
}
var meridianNotificationBell = document.getElementById("meridianNotificationBell");
if (meridianNotificationBell) meridianNotificationBell.addEventListener("click", async function () {
  if (!user || !meridianNotificationDialog) return;
  meridianNotificationDialog.showModal();
  var marked = await supabaseClient.from("meridian_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  await loadMeridianNotifications();
  if (marked.error) {
    var list = document.getElementById("meridianNotificationList");
    if (list) list.insertAdjacentHTML("afterbegin", '<div class="community-empty">Could not mark notifications as read. Please try again.</div>');
  }
});
window.addEventListener("focus", refreshMeridianNotificationCount);
document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshMeridianNotificationCount(); });
var meridianNotificationClose = document.getElementById("meridianNotificationClose");
if (meridianNotificationClose) meridianNotificationClose.addEventListener("click", function () { if (meridianNotificationDialog) meridianNotificationDialog.close(); });
var meridianNotificationList = document.getElementById("meridianNotificationList");
if (meridianNotificationList) meridianNotificationList.addEventListener("click", async function (event) {
  var item = event.target.closest("[data-meridian-notification]");
  if (!item || !user || !supabaseClient) return;
  await supabaseClient.from("meridian_notifications").update({ read_at: new Date().toISOString() }).eq("id", item.dataset.meridianNotification).eq("user_id", user.id);
  if (meridianNotificationDialog) meridianNotificationDialog.close();
  location.hash = item.dataset.notificationType === "mentor_verification_rejected" ? "#settings" : "#sessions";
  await refreshMeridianNotificationCount();
});
var startupLoaderHideTimer = null;
function showStartupLoader(captionText) {
  var loader = document.getElementById("startupLoader");
  if (!loader) return;
  if (startupLoaderHideTimer) window.clearTimeout(startupLoaderHideTimer);
  startupLoaderHideTimer = null;
  loader.dataset.hideScheduled = "";
  var caption = loader.querySelector(".startup-caption");
  if (caption && captionText) caption.textContent = captionText;
  loader.classList.remove("is-done");
}
function hideStartupLoader(immediate) {
  var loader = document.getElementById("startupLoader");
  if (!loader || loader.dataset.hideScheduled) return;
  loader.dataset.hideScheduled = "1";
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var animationRemaining = 0;
  if (!immediate && !reducedMotion) {
    if (loader.getAnimations) {
      try {
        animationRemaining = loader.getAnimations({ subtree: true }).reduce(function (remaining, animation) {
          var timing = animation.effect && animation.effect.getComputedTiming();
          return Math.max(remaining, timing ? Math.max(0, timing.endTime - (animation.currentTime || 0)) : 0);
        }, 0);
      } catch (_loaderAnimationError) {
        animationRemaining = 1900;
      }
    } else {
      animationRemaining = 1900;
    }
  }
  var delay = immediate || reducedMotion ? 0 : Math.max(animationRemaining, 1900);
  startupLoaderHideTimer = window.setTimeout(function () {
    loader.classList.add("is-done");
    startupLoaderHideTimer = null;
  }, delay);
}
function workspaceStorageKey() { return "meridianWorkspace:" + (user && user.id || "guest"); }
var meridianGuidelinesDialog = document.getElementById("meridianGuidelinesDialog");
if (meridianGuidelinesDialog) meridianGuidelinesDialog.addEventListener("cancel", function (event) { event.preventDefault(); });
function guidelineAcknowledgementKey(workspace) { return "meridianGuidelines:v1:" + (user && user.id || "guest") + ":" + workspace; }
function hasAcknowledgedGuidelines(workspace) {
  try { return window.localStorage.getItem(guidelineAcknowledgementKey(workspace)) === "yes"; } catch (_guidelineStorageError) { return false; }
}
function showMeridianGuidelines(workspace, afterAccept) {
  if (!user || !meridianGuidelinesDialog || hasAcknowledgedGuidelines(workspace)) { if (afterAccept) afterAccept(); return; }
  var isMentorWorkspace = workspace === "mentor";
  document.getElementById("meridianGuidelinesRole").textContent = isMentorWorkspace ? "GUIDELINES FOR MERIDIAN MENTORS" : "GUIDELINES FOR MERIDIAN LEARNERS";
  document.getElementById("meridianGuidelinesTitle").textContent = isMentorWorkspace ? "A few things to keep in mind as a mentor" : "A few things to keep in mind as a learner";
  document.getElementById("meridianGuidelinesIntro").textContent = isMentorWorkspace
    ? "Meridian works best when learners can ask questions and share what they are working through with confidence. Please help us keep that space respectful and safe."
    : "Meridian is a peer learning community. These simple guidelines help learners and mentors feel respected and safe while they learn together.";
  var lines = isMentorWorkspace ? [
    "Share from your own experience and be clear about what you know. You are a peer mentor, not a replacement for a teacher, counsellor, or other qualified professional.",
    "Keep conversations focused on learning and the guidance the learner asked for. Do not pressure anyone, make personal or romantic advances, or ask for money.",
    "Keep communication and session arrangements on Meridian. Do not ask learners to move to private messaging or share personal contact details.",
    "Respect a learner’s boundaries and privacy. Do not share their messages, documents, identity, or personal circumstances with others.",
    "Use the report option when something concerning happens, and include the relevant context so the Meridian team can review it fairly.",
    "Be honest in your profile and keep your guidance within the subjects, activities, and experience you selected."
  ] : [
    "Treat mentors and other learners with respect. Harassment, bullying, discrimination, threats, and unwanted personal or romantic messages are not okay.",
    "Keep conversations focused on learning and the guidance you asked for. You can end a conversation and report it if you feel uncomfortable.",
    "Keep communication and session arrangements on Meridian. Do not share personal contact details or ask someone to continue privately elsewhere.",
    "Respect other people’s privacy. Do not post or forward someone’s messages, photos, documents, or personal information without their permission.",
    "Use your own account and share information honestly. Follow any parent or guardian consent requirements that apply to your account.",
    "If something concerning happens, report it using the option where it happened and tell us what we need to understand the situation."
  ];
  document.getElementById("meridianGuidelinesList").innerHTML = lines.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("");
  var acceptButton = document.getElementById("meridianGuidelinesAccept");
  acceptButton.onclick = function () {
    try { window.localStorage.setItem(guidelineAcknowledgementKey(workspace), "yes"); } catch (_guidelineStorageError) {}
    meridianGuidelinesDialog.close();
    if (afterAccept) afterAccept();
  };
  meridianGuidelinesDialog.showModal();
}
function showGuidelinesForCurrentWorkspace() {
  if (!user || onboardingOpen || profileNeedsSetup(user)) return;
  var workspace = canMentor(user) && !canLearn(user) ? "mentor" : activeWorkspace;
  showMeridianGuidelines(workspace);
}
function enterWorkspace(workspace) {
  activeWorkspace = workspace;
  try { window.localStorage.setItem(workspaceStorageKey(), activeWorkspace); } catch (_workspaceError) {}
  paintRoleUI();
  var next = activeWorkspace === "mentor" ? "dashboard" : "home";
  history.replaceState(null, document.title, location.pathname + location.search + "#" + next);
  route();
}
function applyWorkspacePreference() {
  if (!user || normalizeRole(user.role) !== "both") { activeWorkspace = canMentor(user) && !canLearn(user) ? "mentor" : "learner"; return; }
  try {
    var savedWorkspace = window.localStorage.getItem(workspaceStorageKey());
    if (!savedWorkspace) {
      var legacyWorkspaceKey = "peerConnectWorkspace:" + user.id;
      savedWorkspace = window.localStorage.getItem(legacyWorkspaceKey);
      if (savedWorkspace) {
        window.localStorage.setItem(workspaceStorageKey(), savedWorkspace);
        window.localStorage.removeItem(legacyWorkspaceKey);
      }
    }
    activeWorkspace = savedWorkspace === "mentor" ? "mentor" : "learner";
    if (!hasAcknowledgedGuidelines("learner")) activeWorkspace = "learner";
  } catch (_workspaceError) { activeWorkspace = "learner"; }
}
function switchWorkspace() {
  if (!user || normalizeRole(user.role) !== "both") return;
  var nextWorkspace = activeWorkspace === "mentor" ? "learner" : "mentor";
  if (!hasAcknowledgedGuidelines(nextWorkspace)) {
    showMeridianGuidelines(nextWorkspace, function () { enterWorkspace(nextWorkspace); });
    return;
  }
  enterWorkspace(nextWorkspace);
}
var G =
  '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.5-4.2 7-10.3 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';

function paintSign() {
  if (!gs) return;
  if (user) {
    gs.className = "btn ghost";
    gs.innerHTML =
      '<span class="ini2">' +
      esc(ini(user.n)) +
      "</span> " +
      esc(user.n.split(" ")[0]);
  } else {
    gs.className = "btn gbtn";
    gs.textContent = "Sign up / Sign in";
  }
}

async function restoreAuthSession() {
  var params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  passwordRecoveryPending = params.get("type") === "recovery";
  var accessToken = params.get("access_token");
  var refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) {
    var restored = await supabaseClient.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (restored.error) {
      console.error("Could not restore Meridian session:", restored.error.message);
      dbody.innerHTML = '<h3 id="dt">Google sign-in did not finish</h3><p class="muted">Please start sign-in again. If it keeps happening, send us the error: ' + esc(restored.error.message) + '</p><button class="btn" id="retryAuth">Try again</button>';
      if (!dlg.open) dlg.showModal();
      document.getElementById("retryAuth").onclick = function () { dlg.close(); openSign(); };
      return null;
    }
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
    return restored.data.session;
  }
  var current = await supabaseClient.auth.getSession();
  if (current.error) console.error("Could not restore Meridian session:", current.error.message);
  return current.data.session;
}

async function syncAuthUser(authUser) {
  if (!authUser) {
    user = null;
    activeWorkspace = "learner";
    isVerificationAdmin = false;
    studentEntryPending = true;
    posts = [];
    openR = {};
    paintSign();
    paintRoleUI();
    drawFeed();
    if (location.hash) history.replaceState(null, document.title, location.pathname + location.search);
    route();
    if (typeof drawMe === "function" && curRoute === "me") drawMe();
    return;
  }
  var name =
    (authUser.user_metadata &&
      (authUser.user_metadata.display_name ||
        authUser.user_metadata.full_name ||
        authUser.user_metadata.name)) ||
    (authUser.email ? authUser.email.split("@")[0] : "Learner");
  var profileResult = null, locationResult = null, guidanceResult = null, safetyResult = null, privateProfileResult = null, verificationResult = null;
  if (supabaseClient) {
    [profileResult, locationResult, guidanceResult, safetyResult, privateProfileResult] = await Promise.all([
      supabaseClient.from("profiles")
        .select("display_name, role, grade, avatar_url, profile_banner_url")
        .eq("id", authUser.id).maybeSingle(),
      supabaseClient.from("profile_locations")
        .select("city, state, country, school").eq("user_id", authUser.id).maybeSingle(),
      supabaseClient.from("learner_guidance_profiles")
        .select("goal_decision, board, target_exam, help_subjects, preferred_languages, city_tier")
        .eq("user_id", authUser.id).maybeSingle(),
      supabaseClient.from("meridian_account_safety")
        .select("guardian_name, guardian_contact, guardian_contact_type, guardian_consent_verified_at")
        .eq("user_id", authUser.id).maybeSingle(),
      supabaseClient.from("meridian_private_profiles")
        .select("date_of_birth").eq("user_id", authUser.id).maybeSingle(),
    ]);
    if (!profileResult.error && profileResult.data && profileResult.data.display_name) name = profileResult.data.display_name;
    if (!profileResult.error && profileResult.data && canMentor(profileResult.data)) {
      verificationResult = await supabaseClient.from("tutor_verification_requests")
        .select("id, status").eq("user_id", authUser.id).order("submitted_at", { ascending: false }).limit(1).maybeSingle();
    }
  }
  if (profileResult && profileResult.error) {
    showProfileLoadError(profileResult.error);
    return;
  }
  if (locationResult && locationResult.error) {
    showProfileLoadError(locationResult.error);
    return;
  }
  if (guidanceResult && guidanceResult.error) {
    showProfileLoadError(guidanceResult.error);
    return;
  }
  if (safetyResult && safetyResult.error && safetyResult.error.code !== "42P01" && safetyResult.error.code !== "PGRST205" && !/could not find the table.*meridian_account_safety/i.test(authErrorText(safetyResult.error))) {
    showProfileLoadError(safetyResult.error);
    return;
  }
  if (privateProfileResult && privateProfileResult.error) {
    showProfileLoadError(privateProfileResult.error);
    return;
  }
  user = {
    id: authUser.id,
    n: name,
    e: authUser.email || "",
    role: profileResult && profileResult.data ? profileResult.data.role : null,
    grade: profileResult && profileResult.data ? profileResult.data.grade : null,
    avatarUrl: profileResult && profileResult.data ? profileResult.data.avatar_url : null,
    bannerUrl: profileResult && profileResult.data ? profileResult.data.profile_banner_url : null,
    location: locationResult && !locationResult.error ? locationResult.data : null,
    guidance: guidanceResult && !guidanceResult.error ? guidanceResult.data : null,
    safety: safetyResult && !safetyResult.error ? safetyResult.data : null,
    mentorVerificationSubmitted: !!(verificationResult && !verificationResult.error && verificationResult.data),
    privateProfile: privateProfileResult && !privateProfileResult.error ? privateProfileResult.data : null,
    safetySchemaAvailable: !!(safetyResult && !safetyResult.error),
  };
  applyWorkspacePreference();
  // Safety review is handled in the separate Meridian Staff portal.
  isVerificationAdmin = false;
  paintSign();
  paintRoleUI();
  if (profileNeedsSetup(user) && !onboardingOpen) openOnboarding(false);
  if (user.role) loadTutorDirectory();
  if (curRoute === "dashboard" && canMentor(user)) drawTutorDashboard();
  if (typeof drawMe === "function" && curRoute === "me") drawMe();
  route();
  showGuidelinesForCurrentWorkspace();
}

function authErrorText(error) {
  return error && error.message ? error.message : "Something went wrong. Please try again.";
}
async function functionResultErrorText(result) {
  if (result && result.data && result.data.error) return result.data.error;
  var response = result && result.error && result.error.context;
  if (response && typeof response.clone === "function") {
    try {
      var body = await response.clone().json();
      if (body && body.error) return body.error;
    } catch (_responseParseError) {}
  }
  return authErrorText(result && result.error);
}
function missingProfileLocation(location) {
  return !location || [location.school, location.city, location.state, location.country].some(function (value) {
    return !value || String(value).trim() === "" || String(value).toLowerCase() === "not set";
  });
}
function profileNeedsSetup(account) {
  return !!account && (!account.role || !account.grade || missingProfileLocation(account.location) || (canLearn(account) && !account.guidance) || (account.safetySchemaAvailable && (!account.safety || !account.safety.guardian_consent_verified_at)) || (canMentor(account) && !account.mentorVerificationSubmitted));
}

function showProfileLoadError(error) {
  onboardingOpen = false;
  dlg.classList.remove("auth-screen", "profile-dialog", "setup-dialog");
  var permissionError = /permission denied for table (profiles|learner_guidance_profiles)/i.test(authErrorText(error));
  var detail = permissionError
    ? 'Supabase is blocking access to your saved profile. In Supabase, open SQL Editor and run the profile setup and learner goals SQL files from your project, then return here and choose Try again.'
    : authErrorText(error);
  dbody.innerHTML = '<h3 id="dt">Couldn’t load your saved profile</h3><p class="muted">Meridian could not read your account setup, so it won’t ask you to fill it in again until the read works.</p><div class="err" id="profileLoadErr" role="alert">' + esc(detail) + '</div><div class="row"><button class="btn ghost" id="retryProfileLoad">Try again</button><button class="btn" id="profileErrorSignOut">Sign out</button></div>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("retryProfileLoad").onclick = async function () {
    dlg.close();
    var session = await supabaseClient.auth.getSession();
    if (session.error) showProfileLoadError(session.error);
    else if (session.data.session) await syncAuthUser(session.data.session.user);
    else { route(); }
  };
  document.getElementById("profileErrorSignOut").onclick = signOutToLanding;
}

function showPasswordResetForm(email) {
  dlg.classList.remove("auth-screen");
  dbody.innerHTML =
    '<h3 id="dt">Reset your password</h3>' +
    '<p style="color:var(--muted);margin:6px 0 12px">We’ll email you a secure link to choose a new password.</p>' +
    '<label for="resetEmail">Email</label><input id="resetEmail" type="email" autocomplete="email" placeholder="you@example.com" value="' + esc(email || "") + '">' +
    '<div class="err" id="resetErr" role="alert"></div>' +
    '<button class="btn gfull" id="sendReset">Send reset link</button>' +
    '<button class="btn ghost gfull" id="backToSignIn">Back to sign in</button>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("backToSignIn").onclick = function () {
    showAuthForm("signin");
  };
  document.getElementById("sendReset").onclick = async function () {
    var button = document.getElementById("sendReset");
    var message = document.getElementById("resetErr");
    var resetEmail = document.getElementById("resetEmail").value.trim();
    if (!resetEmail) {
      message.textContent = "Enter the email address for your account.";
      return;
    }
    button.disabled = true;
    button.textContent = "Sending…";
    message.textContent = "";
    try {
      var result = await supabaseClient.auth.resetPasswordForEmail(resetEmail, {
        redirectTo: window.location.origin + window.location.pathname,
      });
      if (result.error) message.textContent = authErrorText(result.error);
      else message.textContent = "If an account uses that email, a reset link is on its way. Check your inbox and spam folder.";
    } catch (error) {
      message.textContent = authErrorText(error);
    } finally {
      button.disabled = false;
      button.textContent = "Send reset link";
    }
  };
}

function showPasswordUpdateForm() {
  dlg.classList.remove("auth-screen");
  dbody.innerHTML =
    '<h3 id="dt">Choose a new password</h3>' +
    '<p style="color:var(--muted);margin:6px 0 12px">Use at least 8 characters.</p>' +
    '<label for="newPassword">New password</label><input id="newPassword" type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters">' +
    '<div class="err" id="passwordUpdateErr" role="alert"></div>' +
    '<button class="btn gfull" id="saveNewPassword">Save new password</button>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("saveNewPassword").onclick = async function () {
    var button = document.getElementById("saveNewPassword");
    var message = document.getElementById("passwordUpdateErr");
    var password = document.getElementById("newPassword").value;
    if (password.length < 8) {
      message.textContent = "Use a password with at least 8 characters.";
      return;
    }
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      var result = await supabaseClient.auth.updateUser({ password: password });
      if (result.error) message.textContent = authErrorText(result.error);
      else {
        dlg.close();
        await syncAuthUser(result.data.user);
      }
    } catch (error) {
      message.textContent = authErrorText(error);
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "Save new password";
      }
    }
  };
}

function showAuthForm(mode) {
  var signingUp = mode === "signup";
  dlg.classList.remove("profile-dialog");
  dlg.classList.remove("setup-dialog");
  dlg.classList.add("auth-screen");
  dbody.innerHTML =
    '<section class="auth-form-panel"><h3 id="dt">' + (signingUp ? "Create your account" : "Sign in") + '</h3>' +
    '<p style="color:var(--muted);margin:6px 0 12px">' +
    (signingUp ? "Start with email and password, then finish your profile." : "Use your email and password to sign in.") +
    '</p>' +
    (signingUp
      ? '<label for="authName">Name</label><input id="authName" autocomplete="name" placeholder="Your name">'
      : "") +
    '<label for="authEmail">Email</label><input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com">' +
    '<label for="authPassword">Password</label><input id="authPassword" type="password" minlength="8" autocomplete="' +
    (signingUp ? "new-password" : "current-password") +
    '" placeholder="' + (signingUp ? "At least 8 characters" : "Your password") + '">' +
    '<div class="err" id="authErr" role="alert"></div>' +
    '<button class="btn gfull" id="emailSubmit">' + (signingUp ? "Create account" : "Sign in") + '</button>' +
    '<div class="auth-separator">or</div>' +
    '<button class="btn gbtn gfull" id="googleSignIn">' + G + " Continue with Google</button>" +
    '<p class="note auth-switch">' +
    (signingUp
      ? 'Already have an account? <button class="text-button" id="switchAuth">Sign in</button>'
      : 'New to Meridian? <button class="text-button" id="switchAuth">Create an account</button>') +
    (signingUp ? "" : '<br><button class="text-button" id="forgotPassword">Forgot password?</button>') +
    '</p><button class="text-button auth-return-home" id="backToLanding" type="button">← Back to Meridian</button></section>' +
    '<aside class="auth-brand-panel" aria-label="About Meridian"><div class="auth-brand-top"><img class="auth-brand-wordmark" src="assets/brand/meridian-wordmark-white.svg" alt="Meridian"></div>' +
    '<div class="auth-brand-copy"><div class="auth-brand-eyebrow">Learn together, move forward</div><h2>Good guidance starts peer to peer.</h2>' +
    '<p>Meet learners who understand your classes, questions, and goals. Share what you know and get unstuck together.</p>' +
    '<div class="auth-feature-stack"><div class="auth-feature"><b>◎</b><span><strong>Find a Meridian Mentor</strong> who knows your stage</span></div>' +
    '<div class="auth-feature"><b>↗</b><span><strong>Ask a doubt</strong> and learn from the community</span></div>' +
    '<div class="auth-feature"><b>✓</b><span><strong>Book a Bearings call</strong> with a verified Mentor</span></div></div></div>' +
    '<div class="auth-brand-foot">A peer-learning community</div></aside>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("backToLanding").onclick = function () { dlg.close(); route(); };
  document.getElementById("switchAuth").onclick = function () {
    showAuthForm(signingUp ? "signin" : "signup");
  };
  var forgotPassword = document.getElementById("forgotPassword");
  if (forgotPassword) {
    forgotPassword.onclick = function () {
      showPasswordResetForm(document.getElementById("authEmail").value.trim());
    };
  }
  document.getElementById("emailSubmit").onclick = async function () {
    var button = document.getElementById("emailSubmit");
    var email = document.getElementById("authEmail").value.trim();
    var password = document.getElementById("authPassword").value;
    var message = document.getElementById("authErr");
    if (!email || !password) {
      message.textContent = "Enter your email and password.";
      return;
    }
    if (signingUp) {
      var name = document.getElementById("authName").value.trim();
      if (!name) {
        message.textContent = "Enter your name.";
        return;
      }
      if (password.length < 8) {
        message.textContent = "Use a password with at least 8 characters.";
        return;
      }
    }
    button.disabled = true;
    button.textContent = signingUp ? "Creating account…" : "Signing in…";
    message.textContent = "";
    try {
      if (signingUp) {
        var signup = await supabaseClient.auth.signUp({
          email: email,
          password: password,
          options: {
            data: { display_name: name },
            emailRedirectTo: window.location.origin + window.location.pathname,
          },
        });
        if (signup.error) {
          message.textContent = authErrorText(signup.error);
        } else if (signup.data.session) {
          dlg.close();
          showStartupLoader("Opening your Meridian workspace…");
        } else {
          message.textContent = "Account created. Check your email to confirm it, then return here to sign in.";
        }
      } else {
        var signin = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
        if (signin.error) message.textContent = authErrorText(signin.error);
        else if (signin.data && signin.data.user) {
          dlg.close();
          showStartupLoader("Opening your Meridian workspace…");
        }
        else message.textContent = "Sign-in finished without a user session. Please try again.";
      }
    } catch (error) {
      message.textContent = authErrorText(error);
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = signingUp ? "Create account" : "Sign in";
      }
    }
  };
  document.getElementById("googleSignIn").onclick = async function () {
    var result = await supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (result.error) document.getElementById("authErr").textContent = authErrorText(result.error);
  };
}

function openSign(mode) {
  if (!supabaseClient) {
    dlg.classList.remove("auth-screen");
    dbody.innerHTML =
      '<h3 id="dt">Sign-in is not configured</h3><p style="color:var(--muted)">Add the Supabase project settings in supabase-config.js, then reload this page.</p><div class="row"><button class="btn" id="cx">Close</button></div>';
    dlg.showModal();
    document.getElementById("cx").onclick = function () { dlg.close(); };
    return;
  }
  if (user && (!user.role || !user.grade)) {
    openOnboarding(false);
    return;
  }
  if (user) {
    dlg.classList.remove("auth-screen", "setup-dialog");
    dbody.innerHTML =
      '<h3 id="dt">Your Meridian account</h3><p style="color:var(--muted)">' +
      esc(user.n) +
      "<br>" +
      esc(user.e) +
      (user.role
        ? "<br>Account type: " + accountTypeLabel(user.role)
        : "") +
      '</p><div class="err" id="accountErr" role="alert"></div><div class="row"><button class="btn ghost" id="cx">Close</button><button class="btn" id="so">Sign out</button></div>';
    dlg.showModal();
    document.getElementById("cx").onclick = function () { dlg.close(); };
    document.getElementById("so").onclick = signOutToLanding;
    return;
  }
  showAuthForm(mode || "signin");
}

async function signOutToLanding() {
  var button = document.getElementById("so") || document.getElementById("profileErrorSignOut");
  var message = document.getElementById("accountErr") || document.getElementById("profileLoadErr");
  if (button) { button.disabled = true; button.textContent = "Signing out…"; }
  signingOutInApp = true;
  try {
    var result = await supabaseClient.auth.signOut();
    if (result.error) {
      if (message) message.textContent = authErrorText(result.error);
      if (button) { button.disabled = false; button.textContent = "Sign out"; }
      signingOutInApp = false;
      return;
    }
    // Clear the local signed-in state directly. Avoid another profile reload
    // during sign-out, which can reopen the profile-permission error dialog.
    user = null;
    isVerificationAdmin = false;
    studentEntryPending = true;
    posts = [];
    openR = {};
    paintSign();
    paintRoleUI();
    history.replaceState(null, document.title, location.pathname + location.search);
    route();
    if (dlg.open) dlg.close();
    window.setTimeout(function () { signingOutInApp = false; }, 1200);
  } catch (error) {
    var currentMessage = document.getElementById("accountErr") || document.getElementById("profileLoadErr");
    var currentButton = document.getElementById("so") || document.getElementById("profileErrorSignOut");
    if (currentMessage) currentMessage.textContent = authErrorText(error);
    if (currentButton) { currentButton.disabled = false; currentButton.textContent = "Sign out"; }
    signingOutInApp = false;
  }
}

var learnerGoalDecisionChoices = [
  ["choose_stream", "Choose my stream"],
  ["start_class_11", "Start Class 11 right"],
  ["exam_roadmap", "JEE / NEET roadmap"],
  ["choose_branch_college", "Choose a branch or college"],
  ["recover_result", "Recover from a bad result"],
  ["other", "Other"],
];
var learnerBoardChoices = ["CBSE", "ICSE", "State board", "Other"];
var learnerHelpSubjects = ["Maths", "Physics", "Chemistry", "Biology", "English", "Computer Science", "History", "Accountancy", "Economics", "JEE", "NEET", "Other exams", "Other", "Debate", "MUN", "Public speaking", "Robotics", "Coding", "Olympiads", "Music", "Art", "Theater", "Sports", "Startups", "Chess", "Writing", "Study skills", "Time management", "College and career guidance"];
var learnerLanguageChoices = ["English", "Hindi", "Bengali", "Tamil", "Telugu", "Marathi", "Kannada", "Malayalam", "Gujarati", "Punjabi", "Urdu", "Odia", "Assamese", "Kashmiri", "Konkani", "Manipuri", "Nepali", "Sanskrit", "Sindhi", "Santali", "Dogri", "Bodo", "Other"];
function learnerGoalCheckboxGroup(name, title, options, selected, limit) {
  selected = selected || [];
  var hasCustom = selected.some(function (value) { return options.indexOf(value) < 0; });
  function optionLabels(items) {
    return items.map(function (option) {
      var checked = selected.indexOf(option) >= 0 || (option === "Other" && hasCustom);
      return '<label><input type="checkbox" name="' + esc(name) + '" value="' + esc(option) + '"' + (checked ? ' checked' : '') + '><span>' + esc(option) + '</span></label>';
    }).join("");
  }
  if (name === "learnerHelpSubjects") {
    var skillOptions = ["Debate", "MUN", "Public speaking", "Robotics", "Coding", "Olympiads", "Music", "Art", "Theater", "Sports", "Startups", "Chess", "Writing", "Study skills", "Time management", "College and career guidance"];
    var academicOptions = options.filter(function (option) { return skillOptions.indexOf(option) < 0; });
    var activityOptions = options.filter(function (option) { return skillOptions.indexOf(option) >= 0; });
    return '<fieldset class="profile-goal-group goal-help-subjects" data-goal-limit="' + limit + '"><legend>' + esc(title) + '</legend><div class="profile-subject-academics"><p class="profile-chip-category">Academics</p><div class="goal-checkbox-grid">' + optionLabels(academicOptions) + '</div></div><details class="profile-more-areas"><summary>Skills &amp; activities · More +</summary><div class="profile-subject-skills"><div class="goal-checkbox-grid">' + optionLabels(activityOptions) + '</div></div></details><label class="profile-other-answer"><span>What is the other subject or skill?</span><input type="text" data-other-answer="' + esc(name) + '" maxlength="80" placeholder="Write your subject or skill" value="' + esc(selected.find(function (value) { return options.indexOf(value) < 0; }) || '') + '"></label><small class="muted">Choose up to ' + limit + ' across both groups.</small></fieldset>';
  }
  return '<fieldset class="profile-goal-group' + (limit ? ' goal-help-subjects' : '') + '"' + (limit ? ' data-goal-limit="' + limit + '"' : '') + '><legend>' + esc(title) + '</legend><div class="goal-checkbox-grid">' + options.map(function (option) {
    var checked = selected.indexOf(option) >= 0 || (option === "Other" && hasCustom);
    return '<label><input type="checkbox" name="' + esc(name) + '" value="' + esc(option) + '"' + (checked ? ' checked' : '') + '><span>' + esc(option) + '</span></label>';
  }).join("") + '</div><label class="profile-other-answer"><span>What is the other ' + (name === "learnerLanguages" ? 'language' : 'option') + '?</span><input type="text" data-other-answer="' + esc(name) + '" maxlength="80" placeholder="Type another ' + (name === "learnerLanguages" ? 'language' : 'option') + '" value="' + esc(selected.find(function (value) { return options.indexOf(value) < 0; }) || '') + '"></label>' + (limit ? '<small class="muted">Choose up to ' + limit + '.</small>' : '') + '</fieldset>';
}
function learnerSelectedArray(name) {
  var values = Array.from(dbody.querySelectorAll('input[name="' + name + '"]:checked')).map(function (input) { return input.value; });
  if (values.indexOf("Other") >= 0) {
    var custom = dbody.querySelector('[data-other-answer="' + name + '"]');
    if (custom && custom.value.trim()) values[values.indexOf("Other")] = custom.value.trim();
  }
  return values;
}
function selectedLearnerGoal() {
  var selected = dbody.querySelector('input[name="learnerGoalDecision"]:checked');
  return selected ? selected.value : "";
}
function createMeridianStepper(options) {
  var root = options.root, steps = options.steps, activeIndex = 0, activePanel = null, pendingNext = false;
  var counter = root.querySelector("[data-step-counter]"), segments = root.querySelector("[data-step-segments]"), progress = root.querySelector("[data-step-progress]"), back = root.querySelector("[data-step-back]"), next = root.querySelector("[data-step-next]"), complete = root.querySelector("[data-step-complete]");
  function enabledIndexes() { return steps.map(function (step, index) { return step.enabled ? (step.enabled() ? index : -1) : index; }).filter(function (index) { return index >= 0; }); }
  function render(direction) {
    var indexes = enabledIndexes(), position = indexes.indexOf(activeIndex), step = activeIndex === -1 ? null : steps[activeIndex];
    if (activeIndex !== -1 && position < 0) { activeIndex = indexes[0]; position = 0; step = steps[activeIndex]; }
    root.querySelectorAll("[data-step-panel]").forEach(function (panel) { panel.hidden = true; panel.classList.remove("step-enter-forward", "step-enter-backward"); });
    complete.hidden = true;
    if (!step) {
      complete.hidden = false;
      complete.classList.remove("step-enter-forward", "step-enter-backward");
      complete.classList.add(direction === "back" ? "step-enter-backward" : "step-enter-forward");
      root.querySelector("[data-step-controls]").hidden = true;
      if (counter) counter.textContent = "PROFILE PREVIEW";
      if (segments) segments.replaceChildren();
      if (progress) { progress.setAttribute("aria-valuemax", "100"); progress.setAttribute("aria-valuenow", "100"); }
      if (options.preview) options.preview();
      var completeHeading = complete.querySelector("h1");
      if (completeHeading) completeHeading.focus({ preventScroll: true });
      return;
    }
    root.querySelector("[data-step-controls]").hidden = false;
    var panel = root.querySelector('[data-step-panel="' + step.panel + '"]');
    if (!panel) return;
    panel.hidden = false;
    panel.classList.add(direction === "back" ? "step-enter-backward" : "step-enter-forward");
    activePanel = panel;
    if (counter) counter.textContent = "STEP " + (position + 1) + " OF " + indexes.length;
    if (segments) {
      segments.replaceChildren();
      segments.style.gridTemplateColumns = "repeat(" + indexes.length + ", minmax(0, 1fr))";
      indexes.forEach(function (_, segmentIndex) {
        var segment = document.createElement("span");
        segment.className = "profile-step-segment" + (segmentIndex <= position ? " is-done" : "");
        segment.setAttribute("aria-hidden", "true");
        segments.appendChild(segment);
      });
    }
    if (progress) { progress.setAttribute("aria-valuemax", String(indexes.length)); progress.setAttribute("aria-valuenow", String(position + 1)); }
    if (back) back.disabled = position === 0;
    if (next) next.textContent = position === indexes.length - 1 ? "Review profile" : "Continue";
    var brandLine = root.querySelector("[data-step-brand-line]");
    if (brandLine) brandLine.textContent = step.brandLine || "Your Meridian profile, one step at a time.";
    if (options.preview) options.preview();
    var heading = panel.querySelector("h1");
    if (heading) heading.focus({ preventScroll: true });
  }
  function validateCurrent() {
    var step = steps[activeIndex], message = step && step.validate ? step.validate() : "";
    var error = root.querySelector("#profileErr");
    if (error) error.textContent = message || "";
    if (message) {
      var field = activePanel && activePanel.querySelector("input:not([type=checkbox]), select, textarea");
      if (field) field.focus({ preventScroll: true });
      return false;
    }
    return true;
  }
  function move(direction) {
    var indexes = enabledIndexes(), position = indexes.indexOf(activeIndex);
    if (direction === "next") {
      if (!validateCurrent()) return;
      var advance = function () {
        var currentIndexes = enabledIndexes(), currentPosition = currentIndexes.indexOf(activeIndex);
        if (currentPosition >= currentIndexes.length - 1) { activeIndex = -1; render("next"); return; }
        activeIndex = currentIndexes[currentPosition + 1]; render("next");
      };
      var step = steps[activeIndex];
      if (step && step.beforeNext) {
        if (pendingNext) return;
        pendingNext = true;
        if (next) next.disabled = true;
        if (back) back.disabled = true;
        Promise.resolve().then(step.beforeNext).then(function (allowed) { if (allowed) advance(); }).catch(function () {
          var error = root.querySelector("#profileErr");
          if (error) error.textContent = "We could not check guardian approval right now. Please try again.";
        }).finally(function () {
          pendingNext = false;
          if (next) next.disabled = false;
          if (back) back.disabled = activeIndex === enabledIndexes()[0];
        });
        return;
      }
      advance(); return;
    }
    if (activeIndex === -1) { activeIndex = indexes[indexes.length - 1]; render("back"); return; }
    if (position > 0) { activeIndex = indexes[position - 1]; render("back"); }
  }
  root.addEventListener("click", function (event) {
    if (event.target.closest("[data-step-next]")) { event.preventDefault(); move("next"); }
    else if (event.target.closest("[data-step-back]")) { event.preventDefault(); move("back"); }
    else if (event.target.closest("[data-step-finish]")) { event.preventDefault(); if (options.onFinish) options.onFinish(); }
  });
  root.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.shiftKey || event.target.closest("textarea,button,[role=option]")) return;
    event.preventDefault();
    if (activeIndex === -1) { if (options.onFinish) options.onFinish(); }
    else move("next");
  });
  root.addEventListener("input", function () { if (options.preview) options.preview(); });
  root.addEventListener("change", function () { if (options.preview) options.preview(); });
  render("next");
  return { render: render };
}
async function uploadOnboardingMentorDocuments(schoolId, receipt, errorEl, button) {
  var allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  if ([schoolId, receipt].some(function (file) { return !file || file.size > 5 * 1024 * 1024 || allowed.indexOf(file.type) < 0; })) {
    errorEl.textContent = "Each file must be a JPG, PNG, WebP, or PDF no larger than 5 MB.";
    return false;
  }
  if (!window.crypto || !window.crypto.randomUUID) { errorEl.textContent = "Update your browser before submitting verification."; return false; }
  var buttonLabel = button ? button.textContent : "Review profile";
  if (button) { button.disabled = true; button.textContent = "Uploading privately…"; }
  errorEl.textContent = "";
  var requestId = window.crypto.randomUUID(), uploaded = [];
  var request = await supabaseClient.from("tutor_verification_requests").insert({ id: requestId, user_id: user.id, status: "pending" }).select("id").single();
  if (request.error) {
    errorEl.textContent = authErrorText(request.error);
    if (button) { button.disabled = false; button.textContent = buttonLabel; }
    return false;
  }
  var inputs = [{ file: schoolId, type: "school_id" }, { file: receipt, type: "fee_receipt" }];
  for (var i = 0; i < inputs.length; i++) {
    var safeName = inputs[i].file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "document";
    var path = user.id + "/" + requestId + "/" + inputs[i].type + "-" + safeName;
    var uploadedFile = await supabaseClient.storage.from("tutor-verification").upload(path, inputs[i].file, { contentType: inputs[i].file.type, upsert: false });
    if (uploadedFile.error) {
      if (uploaded.length) await supabaseClient.storage.from("tutor-verification").remove(uploaded.map(function (item) { return item.path; }));
      await supabaseClient.from("tutor_verification_requests").delete().eq("id", requestId).eq("user_id", user.id);
      errorEl.textContent = authErrorText(uploadedFile.error);
      if (button) { button.disabled = false; button.textContent = buttonLabel; }
      return false;
    }
    uploaded.push({ path: path, type: inputs[i].type });
  }
  var metadata = await supabaseClient.from("tutor_verification_documents").insert(uploaded.map(function (item) { return { request_id: requestId, document_type: item.type, storage_path: item.path }; }));
  if (metadata.error) {
    await supabaseClient.from("tutor_verification_requests").delete().eq("id", requestId).eq("user_id", user.id);
    await supabaseClient.storage.from("tutor-verification").remove(uploaded.map(function (item) { return item.path; }));
    errorEl.textContent = authErrorText(metadata.error);
    if (button) { button.disabled = false; button.textContent = buttonLabel; }
    return false;
  }
  if (button) { button.disabled = false; button.textContent = buttonLabel; }
  return true;
}
function openOnboarding(changeRole) {
  if (!user || !supabaseClient || onboardingOpen) return;
  var setupRequired = profileNeedsSetup(user);
  dlg.classList.remove("auth-screen");
  dlg.classList.remove("profile-dialog");
  dlg.classList.add("setup-dialog");
  onboardingOpen = true;
  var selectedRole = normalizeRole(user.role) || (changeRole ? "" : "learner");
  var savedLocation = user.location || {};
  var savedGuidance = user.guidance || {};
  var savedSafety = user.safety || {};
  var savedPrivateProfile = user.privateProfile || {};
  var mentorVerificationSubmitted = !!user.mentorVerificationSubmitted;
  var rolePicker = '<fieldset class="role-options"><legend>How do you want to use Meridian?</legend><button type="button" class="role-option' + (selectedRole === "learner" || selectedRole === "student" ? " selected" : "") + '" data-role="learner" aria-pressed="' + (selectedRole === "learner" || selectedRole === "student") + '"><strong>Learner</strong><span>Find a Meridian Mentor, ask questions, and get guidance.</span></button><button type="button" class="role-option' + (selectedRole === "mentor" || selectedRole === "tutor" ? " selected" : "") + '" data-role="mentor" aria-pressed="' + (selectedRole === "mentor" || selectedRole === "tutor") + '"><strong>Meridian Mentor</strong><span>Share what you know and guide learners in lower classes.</span></button><button type="button" class="role-option' + (selectedRole === "both" ? " selected" : "") + '" data-role="both" aria-pressed="' + (selectedRole === "both") + '"><strong>Both</strong><span>Get guidance from mentors and guide learners in lower classes.</span></button></fieldset>';
  var gradeOptions = [8, 9, 10, 11, 12].map(function (grade) { return '<option value="' + grade + '"' + (Number(user.grade) === grade ? " selected" : "") + '>Class ' + grade + '</option>'; }).join("");
  var goalOptions = learnerGoalDecisionChoices.map(function (item) { return '<label class="profile-goal-choice"><input type="radio" name="learnerGoalDecision" value="' + esc(item[0]) + '"' + (savedGuidance.goal_decision === item[0] ? ' checked' : '') + ' required><span>' + esc(item[1]) + '</span></label>'; }).join("");
  var boardOptions = learnerBoardChoices.map(function (item) { return '<option value="' + esc(item) + '"' + (savedGuidance.board === item ? ' selected' : '') + '>' + esc(item) + '</option>'; }).join("");
  var safetyPanel = '<section class="profile-step-panel" data-step-panel="safety"><h1 tabindex="-1">Profile and guardian consent</h1><label for="profileDob">Date of birth <span class="muted">(required, private)</span></label><input id="profileDob" type="date" autocomplete="bday" required value="' + esc(savedPrivateProfile.date_of_birth || '') + '"><p class="profile-step-hint">Your date of birth is stored in your private profile. It is not used for mentor matching, recommendations, or booking decisions.</p>' + (user.safetySchemaAvailable ? '<p class="profile-step-hint">Meridian emails your parent or guardian a secure confirmation link. They must approve before you can review your profile, post, chat, or book.</p><label for="guardianName">Parent or guardian name</label><input id="guardianName" maxlength="120" required value="' + esc(savedSafety.guardian_name || '') + '"><label for="guardianEmail">Parent or guardian email</label><input id="guardianEmail" type="email" autocomplete="off" maxlength="254" required placeholder="Parent or guardian email" value="' + esc(savedSafety.guardian_contact_type === 'email' ? savedSafety.guardian_contact : '') + '"><p class="profile-step-hint">Enter your parent or guardian’s email, not your own sign-in email. We’ll send them an approval link. You can review your profile only after they approve.</p>' : '') + '</section>';
  var mentorVerificationPanel = '<section class="profile-step-panel" data-step-panel="mentorVerification"><h1 tabindex="-1">Verify your mentor application</h1><p class="profile-step-hint">Upload your school ID and fee receipt. A trusted Meridian reviewer checks them before your mentor profile is listed. These files stay private and are removed after review.</p><div class="verify-doc-fields"><label>School ID card<input id="onboardingSchoolId" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><label>Fee receipt<input id="onboardingFeeReceipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label></div><p class="note">Each file must be JPG, PNG, WebP, or PDF and no larger than 5 MB. Upload only your own current school ID and fee receipt.</p></section>';
  dbody.innerHTML = '<div class="profile-stepper" id="profileStepper">' +
    '<button class="profile-step-close" id="cancelProfile" type="button" aria-label="Close profile setup"' + (setupRequired ? ' hidden' : '') + '>×</button>' +
    '<div class="profile-step-main"><div class="profile-step-top"><span class="profile-step-counter" data-step-counter></span><div class="profile-step-segments" data-step-segments role="progressbar" aria-label="Profile setup progress" aria-valuemin="1" aria-valuemax="6" aria-valuenow="1" data-step-progress></div></div>' +
    '<div class="profile-step-panels">' +
    '<section class="profile-step-panel" data-step-panel="name"><h1 id="dt" tabindex="-1">What should we call you?</h1><p class="profile-step-hint">Use the name you want people to see on your profile.</p><label for="profileName">Name</label><input id="profileName" autocomplete="name" value="' + esc(user.n) + '"></section>' +
    '<section class="profile-step-panel" data-step-panel="class" hidden><h1 tabindex="-1">Which class are you in?</h1><p class="profile-step-hint">Choose your current class, then choose how you want to use Meridian.</p><label for="profileGrade">Class</label><select id="profileGrade" class="profile-class-options" size="5" required aria-label="Choose your class"><option value="">Choose your class</option>' + gradeOptions + '</select>' + rolePicker + '</section>' +
    '<div id="learnerGoalFields" class="learner-goal-fields"><section class="profile-step-panel" data-step-panel="goal" hidden><h1 tabindex="-1">What do you want help with?</h1><p class="profile-step-hint">Choose the main thing you want guidance on. You can change it later.</p><fieldset class="profile-goal-choices"><legend>Your guidance goal</legend><div class="profile-goal-choice-grid">' + goalOptions + '</div></fieldset><label class="profile-other-answer" id="learnerGoalOtherWrap"' + (savedGuidance.goal_decision === "other" ? '' : ' hidden') + '><span>What would you like help with?</span><input id="learnerGoalOther" maxlength="80" value="' + esc(savedGuidance.goal_decision === "other" ? savedGuidance.target_exam || '' : '') + '" placeholder="Describe your goal"></label><label for="learnerTargetExam">Target exam <span class="muted">(optional)</span></label><input id="learnerTargetExam" maxlength="80" value="' + esc(savedGuidance.goal_decision === "other" ? '' : savedGuidance.target_exam || '') + '" placeholder="For example, JEE Main or NEET"></section>' +
    '<section class="profile-step-panel" data-step-panel="subjects" hidden><h1 tabindex="-1">Pick up to 3 subjects or skills</h1><p class="profile-step-hint">Choose up to three areas where you would like guidance.</p>' + learnerGoalCheckboxGroup("learnerHelpSubjects", "Subjects you want help with", learnerHelpSubjects, savedGuidance.help_subjects, 3) + '</section>' +
    '<section class="profile-step-panel" data-step-panel="board" hidden><h1 tabindex="-1">Language and board</h1><p class="profile-step-hint">This helps us find someone who explains things in a way that works for you.</p><label for="learnerBoard">Your board</label><select id="learnerBoard" class="profile-class-options" size="5" required><option value="">Choose your board</option>' + boardOptions + '</select>' + learnerGoalCheckboxGroup("learnerLanguages", "Languages you prefer", learnerLanguageChoices, savedGuidance.preferred_languages) + '</section></div>' +
    '<section class="profile-step-panel" data-step-panel="location" hidden><h1 tabindex="-1">Where are you?</h1><p class="profile-step-hint">City, state, school, and country are required by the current profile setup.</p><label for="profileCity">City</label><input id="profileCity" maxlength="100" autocomplete="address-level2" value="' + esc(savedLocation.city || "") + '"><label for="profileState">State</label><input id="profileState" maxlength="100" autocomplete="address-level1" value="' + esc(savedLocation.state || "") + '"><label for="profileSchool">School (required)</label><input id="profileSchool" maxlength="180" autocomplete="organization" value="' + esc(savedLocation.school || "") + '" placeholder="Your school name"><small class="profile-step-hint">Used for matching. Your school may appear on mentor profiles.</small><label for="profileCountry">Country</label><input id="profileCountry" maxlength="100" autocomplete="country-name" value="' + esc(savedLocation.country || "") + '"><label for="learnerCityTier">City type <span class="muted">(optional)</span></label><select id="learnerCityTier"><option value="">Prefer not to say</option><option value="tier_1"' + (savedGuidance.city_tier === "tier_1" ? ' selected' : '') + '>Tier 1</option><option value="tier_2"' + (savedGuidance.city_tier === "tier_2" ? ' selected' : '') + '>Tier 2</option><option value="tier_3"' + (savedGuidance.city_tier === "tier_3" ? ' selected' : '') + '>Tier 3</option><option value="other"' + (savedGuidance.city_tier === "other" ? ' selected' : '') + '>Other / not sure</option></select></section>' + safetyPanel + mentorVerificationPanel +
    '<section class="profile-step-panel profile-step-complete" data-step-complete hidden><span class="profile-step-counter">PROFILE PREVIEW</span><h1 tabindex="-1">You’re all set</h1><p class="profile-step-hint">Take a quick look. You can edit these details any time.</p><div class="profile-preview-card profile-preview-card-final"><div class="profile-preview-avatar" data-preview-initials>?</div><div><b data-preview-name>Your name</b><span data-preview-class>Class not selected</span></div><p data-preview-goal>Your guidance goal will appear here.</p><div class="profile-preview-subjects" data-preview-subjects></div></div><div class="profile-step-complete-actions"><button class="profile-step-back" type="button" data-step-back>Back</button><button class="btn profile-step-finish" type="button" data-step-finish>Find my Mentors</button></div></section>' +
    '</div><div class="err profile-step-error" id="profileErr" role="alert" aria-live="polite"></div><div class="profile-step-controls" data-step-controls><button class="profile-step-back" type="button" data-step-back>Back</button><button class="btn" type="button" data-step-next>Continue</button></div><button id="saveProfile" type="button" hidden>Continue</button></div>' +
    '<aside class="profile-step-brand"><div class="auth-brand-top"><img class="auth-brand-wordmark" src="assets/brand/meridian-wordmark-white.svg" alt="Meridian"></div><p class="profile-brand-line" data-step-brand-line>Good guidance starts peer to peer.</p><div class="profile-brand-preview"><span class="profile-brand-preview-kicker">LIVE PREVIEW</span><div class="profile-preview-card"><div class="profile-preview-avatar" data-preview-initials>?</div><div><b data-preview-name>Your name</b><span data-preview-class>Class not selected</span></div><p data-preview-goal>Your guidance goal will appear here.</p><div class="profile-preview-subjects" data-preview-subjects></div></div></div><p class="profile-brand-foot">Find someone who has been where you are.</p></aside></div>';
  dlg.dataset.setupRequired = String(setupRequired);
  dlg.oncancel = function (event) { if (dlg.dataset.setupRequired === "true") event.preventDefault(); };
  if (!dlg.open) dlg.showModal();
  var goalFields = document.getElementById("learnerGoalFields");
  function updateGoalVisibility() { goalFields.hidden = !canLearn({ role: selectedRole }); }
  updateGoalVisibility();
  var goalOtherWrap = document.getElementById("learnerGoalOtherWrap");
  dbody.querySelectorAll('input[name="learnerGoalDecision"]').forEach(function (choice) { choice.addEventListener("change", function () { var selectedGoal = selectedLearnerGoal(), errorMessage = document.getElementById("profileErr"); goalOtherWrap.hidden = selectedGoal !== "other"; if (errorMessage) errorMessage.textContent = ""; profileStepPreview(); }); });
  var profileStepperRoot = document.getElementById("profileStepper");
  function profileStepPreview() {
    var previewName = document.getElementById("profileName").value.trim() || "Your name";
    var gradeValue = document.getElementById("profileGrade").value;
    var selectedGoal = selectedLearnerGoal(), goalChoice = learnerGoalDecisionChoices.find(function (item) { return item[0] === selectedGoal; }), goalValue = goalChoice ? goalChoice[1] : "Your guidance goal will appear here.";
    if (selectedGoal === "other" && document.getElementById("learnerGoalOther").value.trim()) goalValue = document.getElementById("learnerGoalOther").value.trim();
    var selectedSubjects = Array.from(dbody.querySelectorAll('input[name="learnerHelpSubjects"]:checked')).map(function (input) { return input.value; });
    profileStepperRoot.querySelectorAll("[data-preview-name]").forEach(function (element) { element.textContent = previewName; });
    profileStepperRoot.querySelectorAll("[data-preview-class]").forEach(function (element) { element.textContent = gradeValue ? "Class " + gradeValue : "Class not selected"; });
    profileStepperRoot.querySelectorAll("[data-preview-goal]").forEach(function (element) { element.textContent = goalValue; });
    profileStepperRoot.querySelectorAll("[data-preview-initials]").forEach(function (element) { element.textContent = ini(previewName); });
    profileStepperRoot.querySelectorAll("[data-preview-subjects]").forEach(function (element) { element.textContent = selectedSubjects.length ? selectedSubjects.join(" · ") : "Subjects and skills will appear here."; });
    var finishButton = profileStepperRoot.querySelector("[data-step-finish]");
    if (finishButton) finishButton.textContent = canMentor({ role: selectedRole }) ? "Start mentoring" : "Find my Mentors";
  }
  var profileStepper = createMeridianStepper({
    root: profileStepperRoot,
    steps: [
      { panel: "name", brandLine: "Start with the name you want your community to see.", validate: function () { return document.getElementById("profileName").value.trim() ? "" : "Add your name to continue."; } },
      { panel: "class", brandLine: "Your class helps us find guidance that fits your stage.", validate: function () { var grade = Number(document.getElementById("profileGrade").value); return !grade || !selectedRole ? "Choose your class and account type to continue." : grade < 8 || grade > 12 ? "Choose a class from 8 to 12." : ""; } },
      { panel: "goal", enabled: function () { return canLearn({ role: selectedRole }); }, brandLine: "Tell us what you are working toward.", validate: function () { var selectedGoal = selectedLearnerGoal(); return !selectedGoal ? "Choose a guidance goal to continue." : selectedGoal === "other" && !document.getElementById("learnerGoalOther").value.trim() ? "Describe the guidance you are looking for." : ""; } },
      { panel: "subjects", enabled: function () { return canLearn({ role: selectedRole }); }, brandLine: "Choose the topics where another learner’s experience could help.", validate: function () { var other = dbody.querySelector('input[name="learnerHelpSubjects"][value="Other"]:checked'); return other && !dbody.querySelector('[data-other-answer="learnerHelpSubjects"]').value.trim() ? "Tell us which other subject or skill you want help with." : dbody.querySelectorAll('input[name="learnerHelpSubjects"]:checked').length <= 3 ? "" : "Choose no more than three subjects."; } },
      { panel: "board", enabled: function () { return canLearn({ role: selectedRole }); }, brandLine: "We use your board and languages to make better matches.", validate: function () { var other = dbody.querySelector('input[name="learnerLanguages"][value="Other"]:checked'); return !document.getElementById("learnerBoard").value ? "Choose your board to continue." : other && !dbody.querySelector('[data-other-answer="learnerLanguages"]').value.trim() ? "Tell us which other language you prefer." : learnerSelectedArray("learnerLanguages").length ? "" : "Choose at least one preferred language."; } },
      { panel: "location", brandLine: "Your city and school help us find a closer match.", validate: function () { return ["profileSchool", "profileCity", "profileState", "profileCountry"].every(function (id) { return document.getElementById(id).value.trim(); }) ? "" : "Add your school, city, state, and country to continue."; } },
      { panel: "safety", enabled: function () { return !!user.safetySchemaAvailable; }, brandLine: "A parent or guardian confirms consent before profile review.", validate: function () {
        var nameInput = document.getElementById("guardianName"), emailInput = document.getElementById("guardianEmail"), email = emailInput.value.trim();
        if (!nameInput.value.trim()) { nameInput.focus({ preventScroll: true }); return "Add your parent or guardian’s name."; }
        if (!email || !emailInput.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { emailInput.focus({ preventScroll: true }); return "Enter a valid parent or guardian email address."; }
        if (user.e && email.toLowerCase() === user.e.trim().toLowerCase()) { emailInput.focus({ preventScroll: true }); return "Use your parent or guardian’s email, not your own sign-in email."; }
        return "";
      }, beforeNext: async function () {
        var message = document.getElementById("profileErr"), nextButton = profileStepperRoot.querySelector("[data-step-next]"), guardianName = document.getElementById("guardianName").value.trim(), guardianEmail = document.getElementById("guardianEmail").value.trim();
        var detailsChanged = guardianName !== (savedSafety.guardian_name || "") || guardianEmail !== (savedSafety.guardian_contact_type === "email" ? savedSafety.guardian_contact || "" : "");
        var safetySave = await supabaseClient.from("meridian_account_safety").upsert({ user_id: user.id, guardian_name: guardianName, guardian_contact: guardianEmail, guardian_contact_type: "email" }, { onConflict: "user_id" });
        if (safetySave.error) { message.textContent = authErrorText(safetySave.error); return false; }
        savedSafety = { ...savedSafety, guardian_name: guardianName, guardian_contact: guardianEmail, guardian_contact_type: "email", guardian_consent_verified_at: detailsChanged ? null : savedSafety.guardian_consent_verified_at || null };
        user.safety = { ...savedSafety };
        var statusResult = await supabaseClient.rpc("meridian_guardian_consent_status");
        if (statusResult.error) { message.textContent = "We could not check guardian approval. Please try again."; return false; }
        var status = statusResult.data || {};
        if (status.status === "confirmed") {
          user.safety.guardian_consent_verified_at = status.confirmed_at || new Date().toISOString();
          savedSafety.guardian_consent_verified_at = user.safety.guardian_consent_verified_at;
          message.textContent = "Guardian approval is confirmed. You can now review your profile.";
          return true;
        }
        if (status.status !== "pending" || status.email_status !== "sent") {
          var emailRequest = await supabaseClient.functions.invoke("meridian-guardian-consent", { body: { action: "request" } });
          if (emailRequest.error) { message.textContent = "We could not send the approval email: " + await functionResultErrorText(emailRequest) + ". Check the guardian email and try again."; if (nextButton) nextButton.textContent = "Send approval email"; return false; }
          status = emailRequest.data || {};
          if (status.status === "confirmed") {
            user.safety.guardian_consent_verified_at = new Date().toISOString();
            savedSafety.guardian_consent_verified_at = user.safety.guardian_consent_verified_at;
            message.textContent = "Guardian approval is confirmed. You can now review your profile.";
            return true;
          }
        }
        message.textContent = "We sent an approval link to " + guardianEmail + ". Ask your parent or guardian to approve it, then select Check approval. Profile review stays locked until they approve.";
        if (nextButton) nextButton.textContent = "Check approval";
        return false;
      } },
      { panel: "mentorVerification", enabled: function () { return canMentor({ role: selectedRole }); }, brandLine: "Submit your school documents before reviewing your profile.", validate: function () {
        if (mentorVerificationSubmitted) return "";
        var schoolId = document.getElementById("onboardingSchoolId"), receipt = document.getElementById("onboardingFeeReceipt");
        if (!schoolId.files[0]) { schoolId.focus({ preventScroll: true }); return "Choose your school ID card to continue."; }
        if (!receipt.files[0]) { receipt.focus({ preventScroll: true }); return "Choose your fee receipt to continue."; }
        return "";
      }, beforeNext: async function () {
        if (mentorVerificationSubmitted) return true;
        var message = document.getElementById("profileErr"), name = document.getElementById("profileName").value.trim(), grade = Number(document.getElementById("profileGrade").value), school = document.getElementById("profileSchool").value.trim(), city = document.getElementById("profileCity").value.trim(), state = document.getElementById("profileState").value.trim(), country = document.getElementById("profileCountry").value.trim();
        var profileSave = await supabaseClient.rpc("save_peer_connect_profile", { p_display_name: name, p_grade: grade, p_role: selectedRole, p_school: school, p_city: city, p_state: state, p_country: country });
        if (profileSave.error && profileSave.error.code === "PGRST202") {
          var profileUpdate = await supabaseClient.from("profiles").update({ display_name: name, grade: grade, role: selectedRole }).eq("id", user.id).select("id").maybeSingle();
          if (profileUpdate.error || !profileUpdate.data) { message.textContent = authErrorText(profileUpdate.error || { message: "Your account profile was not found." }) + " — check the profile setup migration listed in the Meridian setup guide."; return false; }
          var locationUpdate = await supabaseClient.from("profile_locations").upsert({ user_id: user.id, school: school, city: city, state: state, country: country });
          if (locationUpdate.error) { message.textContent = authErrorText(locationUpdate.error) + " — check the profile setup migration listed in the Meridian setup guide."; return false; }
        } else if (profileSave.error) { message.textContent = authErrorText(profileSave.error); return false; }
        user.n = name; user.grade = grade; user.role = selectedRole; user.location = { school: school, city: city, state: state, country: country };
        var uploaded = await uploadOnboardingMentorDocuments(document.getElementById("onboardingSchoolId").files[0], document.getElementById("onboardingFeeReceipt").files[0], message, profileStepperRoot.querySelector("[data-step-next]"));
        if (!uploaded) return false;
        mentorVerificationSubmitted = true;
        user.mentorVerificationSubmitted = true;
        message.textContent = "Your school ID and fee receipt were submitted privately for review. You can now review your profile.";
        return true;
      } },
    ],
    preview: profileStepPreview,
    onFinish: function () {
      var saveButton = document.getElementById("saveProfile"), finishButton = profileStepperRoot.querySelector("[data-step-finish]");
      if (finishButton && finishButton.disabled) return;
      if (finishButton) finishButton.disabled = true;
      var saveResult = saveButton.onclick.call(saveButton);
      Promise.resolve(saveResult).finally(function () { if (dlg.open && finishButton) finishButton.disabled = false; });
    },
  });
  document.getElementById("cancelProfile").onclick = function () { dlg.close(); };
  dbody.querySelectorAll("[data-role]").forEach(function (button) {
    button.onclick = function () {
      if (mentorVerificationSubmitted && !canMentor({ role: button.dataset.role })) {
        document.getElementById("profileErr").textContent = "You have already submitted mentor documents. Keep Meridian Mentor or Both selected to finish this setup.";
        return;
      }
      selectedRole = button.dataset.role;
      setupRequired = profileNeedsSetup({ ...user, role: selectedRole, mentorVerificationSubmitted: mentorVerificationSubmitted });
      dlg.dataset.setupRequired = String(setupRequired);
      var closeSetup = document.getElementById("cancelProfile");
      if (closeSetup) closeSetup.hidden = setupRequired;
      dbody.querySelectorAll("[data-role]").forEach(function (option) {
        var selected = option.dataset.role === selectedRole;
        option.classList.toggle("selected", selected);
        option.setAttribute("aria-pressed", String(selected));
      });
      updateGoalVisibility();
      if (profileStepper) profileStepper.render("next");
    };
  });
  dbody.querySelectorAll("[data-goal-limit] input[type=checkbox]").forEach(function (input) {
    input.addEventListener("change", function () {
      var group = input.closest("[data-goal-limit]"), limit = Number(group.dataset.goalLimit);
      var checked = group.querySelectorAll("input:checked");
      if (checked.length > limit) { input.checked = false; document.getElementById("profileErr").textContent = "Choose up to " + limit + " subjects."; }
      else document.getElementById("profileErr").textContent = "";
    });
  });
  document.getElementById("saveProfile").onclick = async function () {
    var saveButton = this;
    var name = document.getElementById("profileName").value.trim();
    var grade = Number(document.getElementById("profileGrade").value);
    var school = document.getElementById("profileSchool").value.trim();
    var city = document.getElementById("profileCity").value.trim();
    var state = document.getElementById("profileState").value.trim();
    var country = document.getElementById("profileCountry").value.trim();
    var dateOfBirth = document.getElementById("profileDob") ? document.getElementById("profileDob").value || null : savedPrivateProfile.date_of_birth || null;
    var guardianName = document.getElementById("guardianName") ? document.getElementById("guardianName").value.trim() : "", guardianEmail = document.getElementById("guardianEmail") ? document.getElementById("guardianEmail").value.trim() : "";
    var needsLearnerGoals = canLearn({ role: selectedRole });
    var guidance = needsLearnerGoals ? {
      goal_decision: selectedLearnerGoal(),
      board: document.getElementById("learnerBoard").value,
      target_exam: (selectedLearnerGoal() === "other" ? document.getElementById("learnerGoalOther").value.trim() : document.getElementById("learnerTargetExam").value.trim()) || null,
      help_subjects: learnerSelectedArray("learnerHelpSubjects"),
      preferred_languages: learnerSelectedArray("learnerLanguages"),
      city_tier: document.getElementById("learnerCityTier").value || null,
    } : null;
    var message = document.getElementById("profileErr");
    if (!dateOfBirth) { message.textContent = "Add your date of birth to continue. It stays private and is not used for matching."; document.getElementById("profileDob")?.focus(); return; }
    if (!name || !grade || !selectedRole || !school || !city || !state || !country) {
      message.textContent = "Add your name, class, school, city, state, country, and account type.";
      return;
    }
    if (grade < 8 || grade > 12) { message.textContent = "Choose a class from 8 to 12."; return; }
    if (user.safetySchemaAvailable) {
      if (!guardianName || !guardianEmail) { message.textContent = "Add your parent or guardian’s name and email."; return; }
    }
    if (needsLearnerGoals && (!guidance.goal_decision || !guidance.board || guidance.preferred_languages.length < 1 || guidance.help_subjects.length > 3)) {
      message.textContent = "Choose a guidance goal, your board, and at least one preferred language. Choose no more than three subjects.";
      return;
    }
    saveButton.disabled = true;
    saveButton.textContent = "Saving profile…";
    message.textContent = "";
    var saved = await supabaseClient.rpc("save_peer_connect_profile", {
      p_display_name: name, p_grade: grade, p_role: selectedRole,
      p_school: school, p_city: city, p_state: state, p_country: country,
    });
    if (saved.error && saved.error.code === "PGRST202") {
      var profileSave = await supabaseClient.from("profiles").update({ display_name: name, grade: grade, role: selectedRole }).eq("id", user.id).select("id").maybeSingle();
      if (profileSave.error || !profileSave.data) {
        message.textContent = authErrorText(profileSave.error || { message: "Your account profile was not found." }) + " — check the profile setup migration listed in the Meridian setup guide.";
        saveButton.disabled = false; saveButton.textContent = "Continue"; return;
      }
      var locationSave = await supabaseClient.from("profile_locations").upsert({ user_id: user.id, school: school, city: city, state: state, country: country });
      if (locationSave.error) {
        message.textContent = authErrorText(locationSave.error) + " — check the profile setup migration listed in the Meridian setup guide.";
        saveButton.disabled = false; saveButton.textContent = "Continue"; return;
      }
    } else if (saved.error) {
      message.textContent = authErrorText(saved.error);
      saveButton.disabled = false; saveButton.textContent = "Continue"; return;
    }
    if (needsLearnerGoals) {
      var guidanceSave = await supabaseClient.from("learner_guidance_profiles").upsert({ user_id: user.id, ...guidance }, { onConflict: "user_id" });
      if (guidanceSave.error) {
        message.textContent = authErrorText(guidanceSave.error) + " — run supabase/manual-sql/supabase_meridian_safety_moderation.sql in Supabase SQL Editor first.";
        saveButton.disabled = false; saveButton.textContent = "Continue"; return;
      }
      user.guidance = guidance;
    }
    if (user.safetySchemaAvailable) {
      var guardianDetailsChanged = guardianName !== (savedSafety.guardian_name || "") || guardianEmail !== (savedSafety.guardian_contact_type === "email" ? savedSafety.guardian_contact || "" : "");
      var safetySave = await supabaseClient.from("meridian_account_safety").upsert({ user_id: user.id, guardian_name: guardianName, guardian_contact: guardianEmail, guardian_contact_type: "email" }, { onConflict: "user_id" });
      if (safetySave.error) { message.textContent = authErrorText(safetySave.error); saveButton.disabled = false; saveButton.textContent = "Continue"; return; }
      user.safety = { guardian_name: guardianName, guardian_contact: guardianEmail, guardian_contact_type: "email", guardian_consent_verified_at: guardianDetailsChanged ? null : savedSafety.guardian_consent_verified_at || null };
      if (guardianDetailsChanged || !savedSafety.guardian_contact) {
        var guardianEmailRequest = await supabaseClient.functions.invoke("meridian-guardian-consent", { body: { action: "request" } });
        user.safety.guardian_consent_email_status = guardianEmailRequest.error ? "failed" : ((guardianEmailRequest.data || {}).status || "pending");
        if (guardianEmailRequest.error) message.textContent = "Your profile was saved, but Meridian could not send the guardian email: " + await functionResultErrorText(guardianEmailRequest) + ". You can retry from Account settings.";
        else if (user.safety.guardian_consent_email_status === "sent") message.textContent = "Your profile was saved. Meridian emailed your parent or guardian; ask them to check their inbox and confirm.";
      }
    }
    var privateProfileSave = await supabaseClient.from("meridian_private_profiles").upsert({ user_id: user.id, date_of_birth: dateOfBirth }, { onConflict: "user_id" });
    if (privateProfileSave.error) { message.textContent = authErrorText(privateProfileSave.error); saveButton.disabled = false; saveButton.textContent = "Continue"; return; }
    user.privateProfile = { date_of_birth: dateOfBirth };
    user.n = name;
    user.grade = grade;
    user.role = selectedRole;
    user.location = { school: school, city: city, state: state, country: country };
    applyWorkspacePreference();
    onboardingOpen = false;
    paintSign();
    paintRoleUI();
    dlg.close();
    dlg.classList.remove("setup-dialog");
    await loadTutorDirectory();
    if (canMentor(user)) openTutor();
    else {
      location.hash = "home";
      route();
    }
  };
}

gs.addEventListener("click", openSign);
paintSign();

if (
  window.supabase &&
  window.MERIDIAN_SUPABASE_URL &&
  window.MERIDIAN_SUPABASE_PUBLISHABLE_KEY
) {
  supabaseClient = window.supabase.createClient(
    window.MERIDIAN_SUPABASE_URL,
    window.MERIDIAN_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    },
  );
  supabaseClient.auth.onAuthStateChange(function (_event, session) {
    // The initial session is restored explicitly below. Handling it here too
    // creates a second, competing profile load on every page open.
    if (_event === "INITIAL_SESSION") return;
    window.setTimeout(async function () {
      if (_event === "SIGNED_OUT" && signingOutInApp) { signingOutInApp = false; return; }
      try {
        await syncAuthUser(session ? session.user : null);
        if (_event === "PASSWORD_RECOVERY") showPasswordUpdateForm();
        else if (_event === "SIGNED_OUT") {
          history.replaceState(null, document.title, location.pathname + location.search);
          route();
          if (dlg.open) dlg.close();
        }
      } finally {
        hideStartupLoader(true);
      }
    }, 0);
  });
  restoreAuthSession().then(async function (session) {
    await syncAuthUser(session ? session.user : null);
    if (passwordRecoveryPending) {
      passwordRecoveryPending = false;
      showPasswordUpdateForm();
    }
    hideStartupLoader();
  }).catch(function (error) {
    console.error("Could not restore Meridian session:", error.message);
    if (!user) route();
    hideStartupLoader();
  });
  window.setTimeout(function () {
    var loader = document.getElementById("startupLoader");
    if (loader && !loader.classList.contains("is-done")) {
      var caption = loader.querySelector(".startup-caption");
      if (caption) caption.textContent = "Still connecting to Meridian…";
    }
  }, 12000);
} else {
  hideStartupLoader();
}

var mine = false;
var allGuidanceAreas = [
  "Maths", "Physics", "Chemistry", "Biology", "English", "Computer Science", "History",
  "JEE", "NEET", "Olympiads", "Other exams", "Debate", "Art", "Theater", "Music",
  "Sports", "Chess", "Robotics", "Writing", "Public speaking", "Study skills",
  "Time management", "College and career guidance",
];
async function openTutor() {
  // Sign-in uses a full-screen two-column layout. Clear that class before
  // reusing the shared dialog for the compact mentor-profile editor.
  dlg.classList.remove("auth-screen", "profile-dialog", "setup-dialog");
  dlg.classList.add("profile-dialog");
  if (!user) {
    openSign();
    return;
  }
  if (!canMentor(user)) {
    onboardingOpen = false;
    openOnboarding(true);
    return;
  }
  var existingResult = await supabaseClient.from("tutor_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (existingResult.error) { window.alert(authErrorText(existingResult.error) + " — run the updated Meridian migration in Supabase first."); return; }
  var existing = existingResult.data;
  if (existing) {
    mine = true;
  }
  if (mine && !existing) {
    location.hash = "dashboard";
    return;
  }
  var pick = existing ? (existing.subjects || []).slice() : [];
  var journeyResult = await supabaseClient.from("meridian_mentor_journey").select("stage_year,stage,choice,why,completed_at").eq("user_id", user.id).order("position");
  if (journeyResult.error) { window.alert(authErrorText(journeyResult.error) + " — run the updated Meridian migration in Supabase first."); return; }
  var journeyRows = journeyResult.data || [];
  var selectedStrengths = (existing && existing.guidance_strengths && existing.guidance_strengths.length ? existing.guidance_strengths : pick.slice(0,3)).slice();
  var selectedLanguages = existing && existing.guidance_languages ? existing.guidance_languages.slice() : [];
  var selectedGoals = existing && existing.guidance_goals ? existing.guidance_goals.slice() : [];
  var guidanceChoices = allGuidanceAreas.slice();
  pick.forEach(function (area) { if (guidanceChoices.indexOf(area) < 0) guidanceChoices.push(area); });
  var mentorLanguages = ["English","Hindi","Bengali","Gujarati","Kannada","Malayalam","Marathi","Odia","Punjabi","Tamil","Telugu","Urdu","Assamese","Kashmiri","Konkani","Manipuri","Nepali","Sanskrit","Sindhi","Santali","Dogri","Bodo","Other"];
  var guidanceGoals = learnerGoalDecisionChoices.map(function (item) { return { value:item[0], label:item[1] }; });
  var customValue = function (values, options, prefix) { var value = values.find(function (item) { return prefix ? String(item).indexOf(prefix) === 0 : options.indexOf(item) < 0; }); return value ? String(value).replace(prefix || "", "") : ""; };
  var optionGroup = function (key, options, selected) { var custom = customValue(selected, options, key === "goals" ? "other: " : ""); return '<div class="profile-choice-grid" data-profile-array="' + key + '">' + options.map(function (option) { var value=typeof option === "string" ? option : option.value, label=typeof option === "string" ? option : option.label, checked=selected.indexOf(value)>=0 || ((value === "Other" || value === "other") && !!custom); return '<label class="profile-choice"><input type="checkbox" value="' + esc(value) + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>'; }).join("") + '</div>' + (key === "goals" || key === "languages" ? '<label class="profile-other-answer mentor-other-answer"><span>' + (key === "goals" ? 'What other goal have you experienced?' : 'Which other language can you guide in?') + '</span><input type="text" data-profile-other="' + key + '" maxlength="80" placeholder="' + (key === "goals" ? 'Describe the goal' : 'Type another language') + '" value="' + esc(custom) + '"></label>' : ''); };
  var journeyMarkup = function (row) { row=row||{}; return '<article class="journey-edit-row"><div class="journey-edit-grid"><label>Year<input data-journey-year type="number" min="2000" max="' + new Date().getFullYear() + '" value="' + esc(String(row.stage_year||'')) + '" placeholder="2025"></label><label>Stage<input data-journey-stage maxlength="80" value="' + esc(row.stage||'') + '" placeholder="Class 11 PCM"></label><label>What you chose<input data-journey-choice maxlength="180" value="' + esc(row.choice||'') + '" placeholder="Started JEE preparation"></label><label>Why / what changed<textarea data-journey-why maxlength="280" rows="2" placeholder="One thing you learned that could help someone behind you">' + esc(row.why||'') + '</textarea></label><label>Finished this stage<input data-journey-completed type="date" value="' + esc(row.completed_at||'') + '"></label><button type="button" class="btn ghost" data-journey-remove>Remove stage</button></div></article>'; };
  dbody.innerHTML =
    '<h3 id="dt">' + (existing ? "Edit your mentor profile" : "Set up your mentor profile") + '</h3><p style="color:var(--muted);margin:6px 0 0">Your class is saved as Class ' + esc(String(user.grade || "—")) + '.</p>' +
    '<label for="tn">Name</label><input id="tn" placeholder="Full name" autocomplete="name" value="' +
    (user ? esc(user.n) : "") +
    '">' +
    '<label>Areas where you can guide others <span class="muted">(choose up to 8)</span></label><p class="muted">Pick subjects, exams, Olympiads, arts, sports, or any other area where you can share helpful experience.</p><div class="sp" id="sp">' +
    guidanceChoices
      .map(function (s) {
        return (
          '<button type="button" class="chip" aria-pressed="false" data-sub="' +
          esc(s) +
          '">' +
          esc(s) +
          "</button>"
        );
      })
      .join("") +
    '</div><div class="guidance-custom"><label for="customGuidance">Add another area</label><div><input id="customGuidance" maxlength="60" placeholder="For example: guitar, public speaking, NTSE"><button type="button" class="btn ghost" id="addGuidance">Add area</button></div></div>' +
    '<h4>What guidance can you give?</h4><label>Your strongest areas <span class="muted">(choose up to 3)</span></label>' + optionGroup("strengths", guidanceChoices, selectedStrengths) +
    '<label>Goals you have experience with</label>' + optionGroup("goals", guidanceGoals, selectedGoals) +
    '<label>Languages you can guide in <span class="muted">(choose at least 1)</span></label>' + optionGroup("languages", mentorLanguages, selectedLanguages) +
    '<label for="mentorBoard">Board</label><select id="mentorBoard"><option value="">Choose your board</option>' + ["CBSE","ICSE","State board","Other"].map(function (board) { return '<option' + (existing && existing.board === board ? ' selected' : '') + '>' + board + '</option>'; }).join("") + '</select>' +
    '<label for="mentorCityTier">City type</label><select id="mentorCityTier"><option value="">Prefer not to say</option>' + [["tier_1","Tier 1"],["tier_2","Tier 2"],["tier_3","Tier 3"],["other","Other / not sure"]].map(function (item) { return '<option value="' + item[0] + '"' + (existing && existing.city_tier === item[0] ? ' selected' : '') + '>' + item[1] + '</option>'; }).join("") + '</select>' +
    '<label for="mentorStudyStyle">Study style</label><select id="mentorStudyStyle"><option value="">Choose if you want</option>' + [["self_study","Mostly self-study"],["coaching","Coaching"],["mixed","A mix of both"]].map(function (item) { return '<option value="' + item[0] + '"' + (existing && existing.study_style === item[0] ? ' selected' : '') + '>' + item[1] + '</option>'; }).join("") + '</select>' +
    '<label for="mentorBest">Best guidance for</label><input id="mentorBest" maxlength="240" value="' + esc(existing && existing.advises_best || '') + '" placeholder="The choices or problems you can help someone think through">' +
    '<label for="mentorNotFit">When you may not be the right person</label><input id="mentorNotFit" maxlength="240" value="' + esc(existing && existing.advises_not || '') + '" placeholder="Be honest about what you have not experienced">' +
    '<label for="mentorLessons">Mistakes and what you would do differently</label><textarea id="mentorLessons" maxlength="500" rows="3" placeholder="Share a useful lesson from your own path">' + esc(existing && existing.lessons_learned || '') + '</textarea>' +
    '<label for="mentorExams">Exams you know <span class="muted">(comma separated)</span></label><input id="mentorExams" maxlength="240" value="' + esc(existing && (existing.guidance_exams || []).join(', ') || '') + '" placeholder="JEE Main, NEET, Olympiads">' +
    '<input id="mentorPrice" type="hidden" value="0"><p class="muted">Bearings calls are free for everyone.</p>' +
    '<label for="mentorCap">Maximum sessions in one week</label><select id="mentorCap">' + [4,8,12,16,20,30].map(function (cap) { return '<option value="' + cap + '"' + (Number(existing && existing.weekly_session_cap || 8) === cap ? ' selected' : '') + '>' + cap + ' sessions</option>'; }).join("") + '</select>' +
    '<label for="th">Your experience and how you can help</label><textarea id="th" maxlength="500" rows="3" placeholder="For example: I can share how I built confidence for school debates and prepared for competitions.">' + esc(existing ? existing.headline || "" : "") + '</textarea>' +
    '<section class="journey-editor"><div class="journey-editor-heading"><div><h4>Your journey timeline</h4><p class="muted">Add the choices and stages that could help someone a few steps behind you.</p></div><button type="button" class="btn ghost" id="addJourneyStage">Add stage</button></div><div id="journeyEditorRows">' + (journeyRows.length ? journeyRows.map(journeyMarkup).join('') : journeyMarkup(null)) + '</div></section>' +
    '<div class="err" id="err" role="alert"></div>' +
    '<div class="row"><button class="btn ghost" id="cx">Cancel</button><button class="btn" id="ok">' + (existing ? "Save profile" : "Create profile") + '</button></div>' +
    '<div class="note">Your profile appears in mentor search after school verification. Guidance-area and timeline edits do not restart review; changes to your verified name, class, or school do.</div>';
  dlg.showModal();
  document.getElementById("cx").onclick = function () {
    dlg.close();
  };
  pick.forEach(function (s) {
    var selected = Array.from(document.querySelectorAll("#sp [data-sub]")).find(function (button) { return button.dataset.sub === s; });
    if (selected) selected.setAttribute("aria-pressed", "true");
  });
  document.getElementById("sp").onclick = function (e) {
    var b = e.target.closest("[data-sub]");
    if (!b) return;
    var s = b.dataset.sub,
      k = pick.indexOf(s);
    if (k > -1) {
      pick.splice(k, 1);
      b.setAttribute("aria-pressed", "false");
    } else if (pick.length < 8) {
      pick.push(s);
      b.setAttribute("aria-pressed", "true");
    } else {
      document.getElementById("err").textContent = "Choose up to 8 guidance areas.";
    }
  };
  document.getElementById("addGuidance").onclick = function () {
    var input = document.getElementById("customGuidance"), area = input.value.trim(), error = document.getElementById("err");
    if (!area) return;
    if (pick.some(function (item) { return item.toLowerCase() === area.toLowerCase(); })) { error.textContent = "That guidance area is already added."; return; }
    if (pick.length >= 8) { error.textContent = "Choose up to 8 guidance areas."; return; }
    pick.push(area);
    guidanceChoices.push(area);
    var chip = document.createElement("button"); chip.type = "button"; chip.className = "chip"; chip.dataset.sub = area; chip.setAttribute("aria-pressed", "true"); chip.textContent = area;
    document.getElementById("sp").appendChild(chip); input.value = ""; error.textContent = "";
  };
  document.getElementById("addJourneyStage").onclick = function () {
    var rows = document.getElementById("journeyEditorRows");
    if (rows.querySelectorAll(".journey-edit-row").length >= 12) { document.getElementById("err").textContent = "Add up to 12 journey stages."; return; }
    rows.insertAdjacentHTML("beforeend", journeyMarkup(null));
  };
  document.getElementById("journeyEditorRows").addEventListener("click", function (event) {
    var remove = event.target.closest("[data-journey-remove]");
    if (!remove) return;
    var rows = document.getElementById("journeyEditorRows");
    if (rows.querySelectorAll(".journey-edit-row").length === 1) rows.innerHTML = journeyMarkup(null);
    else remove.closest(".journey-edit-row").remove();
  });
  document.getElementById("ok").onclick = async function () {
    var n = document.getElementById("tn").value.trim(),
      h = document.getElementById("th").value.trim(),
      g = "Class " + user.grade,
      er = document.getElementById("err");
    if (!n) {
      er.textContent = "Enter your name.";
      return;
    }
    if (!pick.length) {
      er.textContent = "Choose at least one area where you can guide others.";
      return;
    }
    if (!h) {
      er.textContent = "Add a short note about your experience and how you can help.";
      return;
    }
    var selectedValues = function (key) { var values = Array.from(dbody.querySelectorAll('[data-profile-array="' + key + '"] input:checked')).map(function (input) { return input.value; }); if (values.indexOf("other") >= 0 || values.indexOf("Other") >= 0) { var custom = dbody.querySelector('[data-profile-other="' + key + '"]'); if (custom && custom.value.trim()) values[values.indexOf("other") >= 0 ? values.indexOf("other") : values.indexOf("Other")] = key === "goals" ? "other: " + custom.value.trim() : custom.value.trim(); } return values; };
    var strengths = selectedValues("strengths"), goals = selectedValues("goals"), languages = selectedValues("languages");
    if (!strengths.length || strengths.length > 3) { er.textContent = "Choose 1–3 areas where you feel strongest."; return; }
    if (goals.indexOf("other") >= 0 && !document.querySelector('[data-profile-other="goals"]').value.trim()) { er.textContent = "Describe the other goal you have experience with."; return; }
    if (languages.indexOf("Other") >= 0 && !document.querySelector('[data-profile-other="languages"]').value.trim()) { er.textContent = "Enter the other language you can guide in."; return; }
    if (!languages.length) { er.textContent = "Choose at least one language you can guide in."; return; }
    var journey = Array.from(dbody.querySelectorAll(".journey-edit-row")).map(function (row) {
      return {
        stage_year: row.querySelector("[data-journey-year]").value,
        stage: row.querySelector("[data-journey-stage]").value.trim(),
        choice: row.querySelector("[data-journey-choice]").value.trim(),
        why: row.querySelector("[data-journey-why]").value.trim(),
        completed_at: row.querySelector("[data-journey-completed]").value || null,
      };
    }).filter(function (stage) { return stage.stage || stage.choice || stage.why || stage.stage_year; });
    if (journey.length > 12 || journey.some(function (stage) { return !stage.stage_year || !stage.stage || !stage.choice || stage.why.length < 5; })) {
      er.textContent = "Finish each journey stage with its year, stage, choice, and a short lesson, or remove the empty row."; return;
    }
    var profileText = [h, document.getElementById("mentorBest").value, document.getElementById("mentorNotFit").value, document.getElementById("mentorLessons").value, document.getElementById("mentorExams").value].join(" ");
    if (meridianContactWarning(profileText)) { er.textContent = "Remove phone numbers, email addresses, links, and social handles from your profile."; return; }
    var exams = document.getElementById("mentorExams").value.split(",").map(function (item) { return item.trim(); }).filter(Boolean).slice(0, 12);
    var price = 0, weeklyCap = Number(document.getElementById("mentorCap").value);
    var mentorData = {
      user_id: user.id,
      headline: h,
      subjects: pick,
      skills: strengths,
      experience: h,
      guidance_strengths: strengths,
      guidance_goals: goals,
      guidance_exams: exams,
      guidance_languages: languages,
      board: document.getElementById("mentorBoard").value || null,
      city_tier: document.getElementById("mentorCityTier").value || null,
      study_style: document.getElementById("mentorStudyStyle").value || null,
      advises_best: document.getElementById("mentorBest").value.trim() || null,
      advises_not: document.getElementById("mentorNotFit").value.trim() || null,
      lessons_learned: document.getElementById("mentorLessons").value.trim() || null,
      weekly_session_cap: weeklyCap,
      session_price_inr: price,
      is_available: existing ? existing.is_available : true,
    };
    var saveButton = document.getElementById("ok");
    saveButton.disabled = true; saveButton.textContent = "Saving profile…";
    var profileResult = await supabaseClient
      .from("profiles")
      .update({ display_name: n })
      .eq("id", user.id);
    if (profileResult.error) {
      er.textContent = authErrorText(profileResult.error);
      saveButton.disabled = false; saveButton.textContent = existing ? "Save profile" : "Create profile";
      return;
    }
    var tutorResult = await supabaseClient.from("tutor_profiles").upsert(mentorData, { onConflict: "user_id" });
    if (tutorResult.error) {
      er.textContent = authErrorText(tutorResult.error);
      saveButton.disabled = false; saveButton.textContent = existing ? "Save profile" : "Create profile";
      return;
    }
    var journeySave = await supabaseClient.rpc("meridian_save_journey", { p_stages: journey });
    if (journeySave.error) {
      er.textContent = authErrorText(journeySave.error) + " — your profile is saved, but the journey timeline needs the latest Meridian migration.";
      saveButton.disabled = false; saveButton.textContent = existing ? "Save profile" : "Create profile";
      return;
    }
    user.n = n;
    paintSign();
    mine = true;
    dlg.close();
    await loadTutorDirectory();
    location.hash = "dashboard";
  };
}
document.getElementById("btnTutor").addEventListener("click", openTutor);
document.getElementById("btnTutor2").addEventListener("click", openTutor);

function achievementStatusLabel(status) {
  return status === "approved" ? "Approved for profile" : status === "rejected" ? "Needs changes" : "Waiting for review";
}
async function loadOwnMentorAchievements(target) {
  if (!target || !user) return;
  var result = await supabaseClient.from("mentor_achievements")
    .select("id,category,title,issuer,achievement_year,public_summary,public_evidence_path,status,evidence_path")
    .eq("user_id", user.id).order("created_at", { ascending: false });
  if (result.error) { target.innerHTML = '<p class="muted">Achievement tools need the latest Meridian database migration.</p>'; return; }
  var rows = result.data || [];
  target.innerHTML = rows.length ? rows.map(function (row) {
    return '<article class="mentor-achievement-item"><div><b>' + esc(row.title) + '</b><span class="achievement-status">' + esc(achievementStatusLabel(row.status)) + '</span><p class="muted">' + esc(row.category) + (row.issuer ? ' · ' + esc(row.issuer) : '') + (row.achievement_year ? ' · ' + esc(String(row.achievement_year)) : '') + '</p></div><button type="button" class="btn ghost" data-delete-achievement="' + esc(row.id) + '" data-evidence-path="' + esc(row.evidence_path) + '" data-public-path="' + esc(row.public_evidence_path || '') + '">Remove</button></article>';
  }).join("") : '<p class="muted">No achievements added yet.</p>';
  target.onclick = async function (event) {
    var button = event.target.closest("[data-delete-achievement]");
    if (!button || !window.confirm("Remove this achievement and its uploaded files?")) return;
    button.disabled = true;
    var paths = [button.dataset.evidencePath, button.dataset.publicPath].filter(Boolean);
    var removed = paths.length ? await supabaseClient.storage.from("mentor-achievements").remove(paths) : { error: null };
    if (removed.error) { window.alert(authErrorText(removed.error)); button.disabled = false; return; }
    var deleted = await supabaseClient.from("mentor_achievements").delete().eq("id", button.dataset.deleteAchievement).eq("user_id", user.id);
    if (deleted.error) window.alert(authErrorText(deleted.error));
    await loadOwnMentorAchievements(target);
  };
}
function openMentorAchievementManager() {
  if (!canMentor(user)) return;
  dlg.classList.remove("auth-screen", "profile-dialog", "setup-dialog");
  dlg.classList.add("profile-dialog");
  dbody.innerHTML = '<h3>Achievements and credentials</h3><p class="muted">Share exam results, certificates, medals, or other milestones. Your original proof stays private. Learners see only details approved by a reviewer.</p><p class="note">A public file is optional. Upload only a copy with your school ID number, roll number, address, date of birth, QR codes, signatures, and personal contact details hidden. A reviewer must approve it before learners can open it.</p><div id="mentorAchievementManager"><p class="muted">Loading your achievements…</p></div><div class="row"><button type="button" class="btn ghost" id="closeAchievementManager">Close</button><button type="button" class="btn" id="startAchievementForm">Add achievement</button></div>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("closeAchievementManager").onclick = function () { dlg.close(); };
  document.getElementById("startAchievementForm").onclick = openMentorAchievementForm;
  loadOwnMentorAchievements(document.getElementById("mentorAchievementManager"));
}
function openMentorAchievementForm() {
  if (!canMentor(user)) return;
  var categories = ["Academic result", "Exam or Olympiad", "Debate and public speaking", "Art and performance", "Sports", "Other"],
    wasOpen = dlg.open;
  dlg.classList.remove("auth-screen", "profile-dialog", "setup-dialog");
  dlg.classList.add("profile-dialog");
  dbody.innerHTML = '<h3>Add an achievement</h3><p class="muted">Submit supporting proof privately. Only an approved summary and optional redacted copy can be shown on your profile.</p><label for="achievementCategory">Category</label><select id="achievementCategory">' + categories.map(function (category) { return '<option>' + esc(category) + '</option>'; }).join("") + '</select><label for="achievementTitle">Achievement or result</label><input id="achievementTitle" maxlength="120" placeholder="For example: 92% in Class 10 board exams"><label for="achievementIssuer">Awarded by <span class="muted">(optional)</span></label><input id="achievementIssuer" maxlength="120" placeholder="School, board, or competition"><label for="achievementYear">Year <span class="muted">(optional)</span></label><input id="achievementYear" type="number" min="1900" max="2100" placeholder="2026"><label for="achievementSummary">What should learners know?</label><textarea id="achievementSummary" rows="3" maxlength="500" placeholder="Briefly describe what you achieved or learned."></textarea><div class="verify-doc-fields"><label>Private proof <span class="muted">(required; only you and reviewers can access this)</span><input id="achievementEvidence" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><label>Redacted copy for learners <span class="muted">(optional; reviewed before sharing)</span><input id="achievementPublicCopy" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label></div><p class="note">JPG, PNG, WebP, or PDF, up to 5 MB per file. Never upload identity documents or copies that show private numbers, barcodes, QR codes, signatures, home details, or contact information.</p><div class="err" id="achievementError" role="alert"></div><div class="row"><button type="button" class="btn ghost" id="cancelAchievementForm">Cancel</button><button type="button" class="btn" id="submitAchievement">Send for review</button></div>';
  if (!wasOpen && !dlg.open) dlg.showModal();
  document.getElementById("cancelAchievementForm").onclick = function () { openMentorAchievementManager(); };
  document.getElementById("submitAchievement").onclick = async function () {
    var error = document.getElementById("achievementError"), button = document.getElementById("submitAchievement"),
      title = document.getElementById("achievementTitle").value.trim(), summary = document.getElementById("achievementSummary").value.trim(),
      evidence = document.getElementById("achievementEvidence").files[0], publicCopy = document.getElementById("achievementPublicCopy").files[0],
      allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!title || summary.length < 10 || !evidence) { error.textContent = "Add a title, a short summary, and private proof."; return; }
    if ([evidence, publicCopy].filter(Boolean).some(function (file) { return allowed.indexOf(file.type) < 0 || file.size > 5 * 1024 * 1024; })) { error.textContent = "Each file must be a JPG, PNG, WebP, or PDF under 5 MB."; return; }
    if (!window.crypto || !window.crypto.randomUUID) { error.textContent = "Update your browser before submitting."; return; }
    var id = window.crypto.randomUUID(), yearValue = document.getElementById("achievementYear").value,
      extension = function (file) { return file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "bin"; },
      evidencePath = user.id + "/" + id + "/evidence/" + window.crypto.randomUUID() + "." + extension(evidence),
      publicPath = publicCopy ? user.id + "/" + id + "/public/" + window.crypto.randomUUID() + "." + extension(publicCopy) : null;
    button.disabled = true; button.textContent = "Uploading privately…"; error.textContent = "";
    var inserted = await supabaseClient.from("mentor_achievements").insert({
      id: id, user_id: user.id, category: document.getElementById("achievementCategory").value,
      title: title, issuer: document.getElementById("achievementIssuer").value.trim() || null,
      achievement_year: yearValue ? Number(yearValue) : null, public_summary: summary,
      evidence_path: evidencePath, public_evidence_path: publicPath, status: "pending",
    });
    if (inserted.error) { error.textContent = authErrorText(inserted.error) + " — run the latest Meridian database migration first."; button.disabled = false; button.textContent = "Send for review"; return; }
    var uploadedPaths = [];
    var files = [{ file: evidence, path: evidencePath }]; if (publicCopy) files.push({ file: publicCopy, path: publicPath });
    for (var i = 0; i < files.length; i++) {
      var upload = await supabaseClient.storage.from("mentor-achievements").upload(files[i].path, files[i].file, { contentType: files[i].file.type, upsert: false });
      if (upload.error) {
        if (uploadedPaths.length) await supabaseClient.storage.from("mentor-achievements").remove(uploadedPaths);
        await supabaseClient.from("mentor_achievements").delete().eq("id", id).eq("user_id", user.id);
        error.textContent = authErrorText(upload.error); button.disabled = false; button.textContent = "Send for review"; return;
      }
      uploadedPaths.push(files[i].path);
    }
    openMentorAchievementManager();
  };
}

function paintRoleUI() {
  var isTutor = canMentor(user);
  var isSignedIn = !!user;
  var notificationBell = document.getElementById("meridianNotificationBell");
  if (notificationBell) notificationBell.hidden = !isSignedIn;
  if (isSignedIn) refreshMeridianNotificationCount();
  var isBoth = !!user && normalizeRole(user.role) === "both";
  document.querySelectorAll('[data-role-nav="tutor"]').forEach(function (el) { el.hidden = !isTutor || (isBoth && activeWorkspace !== "mentor"); });
  document.querySelectorAll('[data-workspace-nav="learner"]').forEach(function (el) { el.hidden = isTutor && (!isBoth || activeWorkspace !== "learner"); });
  document.querySelectorAll('[data-workspace-nav="mentor"]').forEach(function (el) { el.hidden = !isTutor || (isBoth && activeWorkspace !== "mentor"); });
  document.querySelectorAll('[data-workspace-switch]').forEach(function (button) { button.hidden = !isBoth; button.textContent = activeWorkspace === "mentor" ? "Switch to learner" : "Switch to mentor"; });
  var pricingLinks = document.querySelectorAll('[data-nav="pricing"]'); pricingLinks.forEach(function (el) { el.hidden = isTutor && (!isBoth || activeWorkspace !== "learner"); });
  document.querySelectorAll('.admin-only').forEach(function (el) { el.hidden = !isVerificationAdmin; });
  var become = document.getElementById("btnTutor");
  var becomeFromPricing = document.getElementById("btnTutor2");
  if (become) become.hidden = isSignedIn;
  if (becomeFromPricing) becomeFromPricing.hidden = isSignedIn;
  var title = document.getElementById("homeTitle");
  var intro = document.getElementById("homeIntro");
  var actions = document.getElementById("homeActions");
  var cards = document.getElementById("homeCards");
  if (isTutor && (!isBoth || activeWorkspace === "mentor")) {
    if (title) title.textContent = "Your mentor workspace.";
    if (intro) intro.textContent = "Review bookings, help learners make progress, and manage your mentoring profile.";
    if (actions) actions.innerHTML = '<a class="btn signal-primary" href="#dashboard">Open mentor dashboard <span aria-hidden="true">↗</span></a><a class="btn ghost" href="#settings">Mentor settings</a>';
    if (cards) cards.innerHTML = '<a href="#dashboard"><b>Bookings</b><span>Review learner requests and upcoming sessions.</span></a><a href="#doubts"><b>Guide learners</b><span>Share useful answers with the community.</span></a><a href="#sessions"><b>Sessions</b><span>Open booked chats and session details.</span></a>';
  } else {
    if (title) title.textContent = "Find a mentor who gets it.";
    if (intro) intro.textContent = "Meridian is a guidance network for learners. Find a Meridian Mentor who has been through your stage and get help with what comes next.";
    if (actions) actions.innerHTML = '<a class="btn signal-primary" href="#q">Find a mentor <span aria-hidden="true">↗</span></a><a class="btn ghost" href="#doubts">Ask a question</a>';
    if (cards) cards.innerHTML = '<a href="#home"><b>Mentors</b><span>Find verified mentors by subject and location.</span></a><a href="#doubts"><b>Questions</b><span>Ask questions, upvote the best ones, and answer what you know.</span></a><a href="#pricing"><b>Pricing</b><span>Free for learners and mentors. Optional Blue Tick may come later.</span></a>';
  }
}
var scheduleMentors = [], scheduleTypes = [], scheduleSlots = [], scheduleSlotsContext = null;
var selectedScheduleSlotIndex = null;
var activeChatSession = null, sessionChatPoll = null, sessionChatClock = null, sessionChatSignature = "", sessionChatSignedAt = 0, sessionChatBusy = false;
var mentorNotesEnsuredPairs = new Set(), mentorNotesEnsurePending = Object.create(null), mentorNotesSaveTimers = new WeakMap();
function isoTodayIn(timezone) {
  var parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  var values = {}; parts.forEach(function (part) { values[part.type] = part.value; });
  return values.year + "-" + values.month + "-" + values.day;
}
function zonedInputToIso(value, timezone) {
  var parts = value.split(/[T:-]/).map(Number);
  if (parts.length < 5 || parts.some(function (part) { return !Number.isFinite(part); })) return null;
  var wall = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4]);
  var candidate = wall;
  for (var i = 0; i < 3; i++) {
    var formatted = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(candidate));
    var got = {}; formatted.forEach(function (part) { got[part.type] = Number(part.value); });
    var shown = Date.UTC(got.year, got.month - 1, got.day, got.hour, got.minute);
    candidate += wall - shown;
  }
  return new Date(candidate).toISOString();
}
function sessionTime(value, timezone) {
  return new Intl.DateTimeFormat(undefined, { timeZone: timezone || "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) + " · " + (timezone || "Asia/Kolkata");
}
function sessionClock(value, timezone) {
  return new Intl.DateTimeFormat(undefined, { timeZone: timezone || "Asia/Kolkata", timeStyle: "short" }).format(new Date(value));
}
function moveIsoDate(value, days) {
  var date = new Date(value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function paintSessionDateStrip() {
  var strip = document.getElementById("sessionDateStrip"), input = document.getElementById("sessionDate");
  if (!strip || !input) return;
  var first = input.value || isoTodayIn("Asia/Kolkata"), today = isoTodayIn("Asia/Kolkata");
  strip.innerHTML = Array.from({ length: 7 }, function (_, index) {
    var date = moveIsoDate(first, index), label = date === today ? "Today" : new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
    return '<button type="button" class="session-date' + (date === first ? ' selected' : '') + '" data-session-date="' + date + '"><span>' + label + '</span><b>' + Number(date.slice(-2)) + '</b></button>';
  }).join("");
}
async function startMentorBooking(tutor) {
  if (!tutor || !tutor.user_id) return;
  if (!user) { openSign(); return; }
  if (!canLearn(user)) { window.alert("Choose Learner or Both in your profile to book a mentor."); return; }
  if (user.safetySchemaAvailable && supabaseClient) {
    var guardianStatus = await supabaseClient.rpc("meridian_guardian_consent_status");
    if (!guardianStatus.error && guardianStatus.data && guardianStatus.data.status === "confirmed") {
      user.safety = user.safety || {};
      user.safety.guardian_consent_verified_at = guardianStatus.data.confirmed_at || user.safety.guardian_consent_verified_at || new Date().toISOString();
    }
  }
  if (!user.safetySchemaAvailable || !user.safety || !user.safety.guardian_consent_verified_at) { window.alert("A parent or guardian must confirm consent before bookings unlock. Add their details in Account settings and ask them to approve the Meridian email."); return; }
  pendingBookingMentorId = tutor.user_id;
  scheduleMentors = [{ id: tutor.user_id, name: tutor.n || "Verified mentor", price: 0 }];
  scheduleTypes = [];
  scheduleSlots = [];
  selectedScheduleSlotIndex = null;
  var title = document.getElementById("bookingMentorTitle"), dialog = document.getElementById("bookingDialog");
  if (title) title.textContent = tutor.n || "Verified mentor";
  renderBookingForm();
  if (dialog && !dialog.open) dialog.showModal();
  requestAnimationFrame(updateBookingStoryTrack);
}
function updateBookingStoryTrack() {
  var dialog = document.getElementById("bookingDialog"), track = document.getElementById("bookingStoryTrack");
  if (!dialog || !track) return;
  var keys = ["question", "date", "slot"], sections = keys.map(function (key) { return dialog.querySelector('[data-booking-story-section="' + key + '"]'); });
  var active = 0, anchor = track.getBoundingClientRect().bottom + 36, best = Infinity;
  sections.forEach(function (section, index) { if (!section) return; var distance = Math.abs(section.getBoundingClientRect().top - anchor); if (distance < best) { best = distance; active = index; } });
  track.querySelectorAll("[data-booking-story-jump]").forEach(function (button, index) { if (index === active) button.setAttribute("aria-current", "step"); else button.removeAttribute("aria-current"); });
  track.style.setProperty("--booking-story-progress", String((active + 1) / keys.length));
}
document.getElementById("bookingStoryTrack").addEventListener("click", function (event) {
  var button = event.target.closest("[data-booking-story-jump]"); if (!button) return;
  var section = document.querySelector('#bookingDialog [data-booking-story-section="' + button.dataset.bookingStoryJump + '"]');
  if (section) section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
});
document.getElementById("bookingDialog").addEventListener("scroll", updateBookingStoryTrack, { passive: true });
window.addEventListener("resize", updateBookingStoryTrack, { passive: true });
function renderBookingForm() {
  var root = document.getElementById("bookingForm"); if (!root) return;
  if (!scheduleMentors.length) { root.innerHTML = '<div class="community-empty">No verified mentors are available for booking right now.</div><a class="btn ghost" href="#home">Browse mentors</a>'; return; }
  var selectedMentor = selectedScheduleMentor();
  root.innerHTML = '<div class="schedule-form"><input id="sessionType" type="hidden"><p class="session-policy-note">One free 30-minute Bearings call · Daily 8:00 AM–12:00 AM IST (last start 11:30 PM)</p><label class="booking-question-step" data-booking-story-section="question">What would you like guidance on? <span class="muted">(20–300 characters; keep it focused on learning)</span><textarea id="bookingQuestion" maxlength="300" minlength="20" rows="3" placeholder="For example: I understand the method, but I take too long on algebra questions. How can I improve my speed?" required></textarea></label><label class="session-date-label" data-booking-story-section="date">Choose a day<input id="sessionDate" type="date" min="' + isoTodayIn("Asia/Kolkata") + '" value="' + isoTodayIn("Asia/Kolkata") + '"></label><div id="sessionDateStrip" class="session-date-strip" aria-label="Choose a day"></div><p id="sessionBookingMessage" class="muted" role="status"></p></div><div id="sessionSlots" class="schedule-slots" data-booking-story-section="slot"><div class="community-empty">Finding open times…</div></div><div class="session-booking-footer"><span class="session-price-note">Free · 30 minutes</span><button class="btn" id="requestSession" type="button" hidden disabled>Request free call</button></div>';
  paintSessionDateStrip();
  updateBookingStoryTrack();
  document.getElementById("sessionDate").onchange = function () { paintSessionDateStrip(); loadSessionSlots(); };
  document.getElementById("sessionDateStrip").onclick = function (event) {
    var day = event.target.closest("[data-session-date]"); if (!day) return;
    document.getElementById("sessionDate").value = day.dataset.sessionDate;
    selectedScheduleSlotIndex = null;
    paintSessionDateStrip();
    loadSessionSlots();
  };
  root.onclick = async function (event) {
    var slotButton = event.target.closest("[data-session-slot]");
    if (slotButton) {
      selectedScheduleSlotIndex = Number(slotButton.dataset.sessionSlot);
      root.querySelectorAll("[data-session-slot]").forEach(function (button) { button.classList.toggle("selected", button === slotButton); });
      var slot = scheduleSlots[selectedScheduleSlotIndex], requestButton = document.getElementById("requestSession"), message = document.getElementById("sessionBookingMessage");
      if (requestButton) { requestButton.hidden = false; requestButton.disabled = false; }
      if (message && slot) message.textContent = "Selected " + sessionTime(slot.starts_at, slot.timezone) + ". Confirm to send your request.";
      return;
    }
    var request = event.target.closest("#requestSession");
    if (!request || selectedScheduleSlotIndex === null || !scheduleSlotsContext) return;
    var question = document.getElementById("bookingQuestion"), questionText = question ? question.value.trim() : "", status = document.getElementById("sessionBookingMessage");
    if (questionText.length < 20 || questionText.length > 300) { if (status) status.textContent = "Add a learning question between 20 and 300 characters."; if (question) question.focus(); return; }
    if (meridianContactWarning(questionText)) { if (status) status.textContent = "For safety, remove phone numbers, emails, links, and social handles. Ask your learning question without private contact details."; if (question) question.focus(); return; }
    request.disabled = true; request.textContent = "Sending request…";
    var chosen = scheduleSlots[selectedScheduleSlotIndex];
    var result = await supabaseClient.from("peer_sessions").insert({ connection_id: null, session_type_id: scheduleSlotsContext.typeId, learner_id: user.id, mentor_id: scheduleSlotsContext.mentorId, starts_at: chosen.starts_at, ends_at: chosen.ends_at, timezone: chosen.timezone, learner_note: questionText, status: "pending" }).select("id,price_inr").single();
    if (result.error) {
      if (status) {
        var bookingMentor = selectedScheduleMentor();
        var bookingError = authErrorText(result.error);
        status.textContent = /This Senior is not cleared for bookings/i.test(bookingError)
          ? bookingError + " Booking mentor: " + (bookingMentor && bookingMentor.name || "Unknown") + " (" + scheduleSlotsContext.mentorId + ")."
          : bookingError;
      }
      request.disabled = false; request.textContent = "Request free call"; return;
    }
    if (status) status.textContent = "Your free call request has been sent. The Mentor will confirm it.";
    request.textContent = "Request sent"; request.disabled = true; selectedScheduleSlotIndex = null;
    await loadSessionSlots(); await loadPeerSessionList();
  };
  loadSessionTypes();
}
function openMeridianCheckout(order, sessionId, button, status) {
  var start = function () {
    var checkout = new window.Razorpay({
      key: order.keyId, amount: order.amount, currency: order.currency || "INR", name: "Meridian",
      description: "30-minute guidance call", order_id: order.orderId,
      theme: { color: "#d878b1" },
      handler: async function (payment) {
        if (status) status.textContent = "Verifying payment securely…";
        var verified = await supabaseClient.functions.invoke("meridian-verify-payment", { body: { sessionId: sessionId, paymentId: payment.razorpay_payment_id, orderId: payment.razorpay_order_id, signature: payment.razorpay_signature } });
        if (verified.error || verified.data && verified.data.error) { if (status) status.textContent = verified.data && verified.data.error || "Payment verification is still processing. Check your sessions in a moment."; button.disabled = false; return; }
        if (status) status.textContent = "Payment verified. Your booking request has been sent to the mentor.";
        selectedScheduleSlotIndex = null; button.textContent = "Payment verified"; button.disabled = true;
        await loadSessionSlots(); await loadPeerSessionList();
      },
      modal: { ondismiss: async function () {
        if (status) status.textContent = "Checkout closed. The unpaid slot will be released shortly; you can choose another time.";
        button.disabled = false; button.textContent = "Continue to secure payment";
        await supabaseClient.rpc("meridian_abandon_unpaid_booking", { p_session_id: sessionId });
        await loadSessionSlots();
      } },
    });
    checkout.on("payment.failed", function (failure) { if (status) status.textContent = failure.error && failure.error.description || "Payment was not completed. Choose another payment method or try again."; button.disabled = false; });
    checkout.open();
  };
  if (window.Razorpay) { start(); return; }
  var script = document.querySelector('script[data-meridian-razorpay]');
  if (!script) { script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js"; script.dataset.meridianRazorpay = "true"; document.head.appendChild(script); }
  script.addEventListener("load", start, { once: true });
  script.addEventListener("error", async function () { if (status) status.textContent = "Secure checkout could not load. Please try again."; button.disabled = false; await supabaseClient.rpc("meridian_abandon_unpaid_booking", { p_session_id: sessionId }); }, { once: true });
}
function selectedScheduleMentor() {
  return scheduleMentors.find(function (mentor) { return mentor.id === pendingBookingMentorId; }) || null;
}
async function loadSessionTypes() {
  var mentor = selectedScheduleMentor(), typeInput = document.getElementById("sessionType");
  if (!mentor || !typeInput) return;
  scheduleTypes = [];
  scheduleSlots = [];
  selectedScheduleSlotIndex = null;
  typeInput.value = "";
  var result = await supabaseClient.from("peer_session_types").select("id,duration_minutes,timezone,is_platform_session").eq("mentor_id", mentor.id).eq("is_platform_session", true).eq("is_active", true).maybeSingle();
  if (result.error || !result.data) { var msg=document.getElementById("sessionBookingMessage"); if(msg)msg.textContent=result.error ? authErrorText(result.error) : "Company booking setup is not ready for this mentor."; document.getElementById("sessionSlots").innerHTML='<div class="community-empty">Booking setup is unavailable right now.</div>'; return; }
  scheduleTypes = [result.data];
  typeInput.value = result.data.id;
  loadSessionSlots();
}
async function loadSessionSlots() {
  var mentor = selectedScheduleMentor(), typeSelect = document.getElementById("sessionType"), dateInput = document.getElementById("sessionDate"), slotsRoot = document.getElementById("sessionSlots");
  selectedScheduleSlotIndex = null;
  var requestButton = document.getElementById("requestSession"); if (requestButton) { requestButton.hidden = true; requestButton.disabled = true; }
  if (!mentor || !typeSelect || !dateInput || !slotsRoot || !typeSelect.value) { if(slotsRoot)slotsRoot.innerHTML='<div class="community-empty">Company-set times will appear here.</div>'; return; }
  var type = scheduleTypes.find(function (item) { return item.id === typeSelect.value; });
  if (!type) return;
  slotsRoot.innerHTML = '<div class="local-loading">Finding open times…</div>';
  var result = await supabaseClient.rpc("get_peer_session_slots", { p_mentor_id: mentor.id, p_session_type_id: type.id, p_from: dateInput.value, p_days: 1 });
  if (result.error) { slotsRoot.innerHTML = '<div class="community-empty">' + esc(authErrorText(result.error)) + '</div>'; return; }
  scheduleSlots = (result.data || []).filter(function (slot) {
    var parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(slot.starts_at));
    var hour = Number(parts.find(function (part) { return part.type === "hour"; }).value);
    var minute = Number(parts.find(function (part) { return part.type === "minute"; }).value);
    return hour >= 8 && (hour < 23 || hour === 23 && minute <= 30);
  });
  scheduleSlotsContext = { mentorId: mentor.id, typeId: type.id };
  slotsRoot.innerHTML = scheduleSlots.length ? scheduleSlots.map(function (slot, index) { return '<button class="schedule-slot" type="button" data-session-slot="' + index + '">' + esc(sessionClock(slot.starts_at, slot.timezone)) + '</button>'; }).join("") : '<div class="community-empty">No open times on this day. Pick another date or check back later.</div>';
}
// Keep the video-call implementation in place, but don't expose it until the provider is live.
var MERIDIAN_VIDEO_CALLS_ENABLED = false;
function peerSessionRowMarkup(row) {
  var learner = relationRow(row.learner), mentor = relationRow(row.mentor);
  var isMentor = row.mentor_id === user.id, actions = "", chatControl = "", videoControl = "", now = Date.now();
  var starts = new Date(row.starts_at).getTime(), ends = new Date(row.ends_at).getTime();
  if (isMentor && row.status === "pending") actions = '<button class="btn" data-session-action="confirmed" data-session-id="' + esc(row.id) + '">Confirm</button><button class="btn ghost" data-session-action="declined" data-session-id="' + esc(row.id) + '">Decline</button>';
  if (isMentor && row.status === "confirmed") {
    var completedAttrs = now < starts ? ' disabled data-session-unlock-at="' + starts + '" title="Available after the booked session starts"' : "";
    var noShowAttrs = now < ends ? ' disabled data-session-unlock-at="' + ends + '" title="Available after the booked session ends"' : "";
    actions = '<button class="btn" data-session-action="completed" data-session-id="' + esc(row.id) + '"' + completedAttrs + '>Mark completed</button><button class="btn ghost" data-session-action="no_show" data-session-id="' + esc(row.id) + '"' + noShowAttrs + '>Mark no-show</button>' +
      (now < starts
        ? '<span class="session-action-note" data-session-action-note="completed">Mark completed unlocks at ' + esc(sessionClock(row.starts_at, row.timezone)) + ' · No-show after ' + esc(sessionClock(row.ends_at, row.timezone)) + '</span>'
        : now < ends ? '<span class="session-action-note" data-session-action-note="no_show">No-show available after ' + esc(sessionClock(row.ends_at, row.timezone)) + '</span>' : "");
  }
  if (MERIDIAN_VIDEO_CALLS_ENABLED && row.status === "confirmed" && (row.payment_status === "captured" || Number(row.price_inr) === 0) && now >= starts - 5 * 60 * 1000 && now < ends) videoControl = '<button class="btn" data-video-session="' + esc(row.id) + '" data-video-peer="' + esc(isMentor ? row.learner_id : row.mentor_id) + '">Join video</button>';
  if (row.status === "confirmed") {
    if (now >= ends) chatControl = '<button class="btn ghost" data-session-chat="' + esc(row.id) + '">View chat history</button>';
    else if (now >= starts) chatControl = '<button class="btn" data-session-chat="' + esc(row.id) + '">Open session chat</button>';
    else chatControl = '<button class="btn ghost session-chat-locked" type="button" disabled title="The booked chat opens when the session starts">Chat opens ' + esc(sessionTime(row.starts_at, row.timezone)) + '</button>';
  } else if (["completed", "no_show", "cancelled"].includes(row.status) && starts <= now) {
    chatControl = '<button class="btn ghost" data-session-chat="' + esc(row.id) + '">View chat history</button>';
  } else if (row.status === "pending") chatControl = '<span class="session-chat-locked">Chat opens after the mentor confirms</span>';
  if (!isMentor && row.status === "completed" && ends <= now) chatControl += '<button class="btn ghost" data-session-feedback="' + esc(row.id) + '">Rate guidance</button>';
  return '<article class="session-row"><b>30-minute Bearings call · ' + esc(row.status.replace("_", " ")) + '</b><p>' + esc(isMentor ? (learner.display_name || "Learner") : (mentor.display_name || "Mentor")) + ' · ' + esc(sessionTime(row.starts_at, row.timezone)) + '</p>' + (row.learner_note ? '<p>Guidance question: ' + esc(row.learner_note) + '</p>' : '') + ((actions || chatControl || videoControl) ? '<div class="session-actions">' + actions + chatControl + videoControl + '</div>' : '') + '</article>';
}
function askMeridianDeclineReason() {
  var answer = window.prompt("Why can’t you accept this Bearings call? Enter 1, 2, 3, or 4.\n1 — No longer available\n2 — Schedule conflict\n3 — Not a good guidance match\n4 — Other");
  if (answer === null) return null;
  return ({ "1": "unavailable", "2": "schedule_conflict", "3": "not_a_match", "4": "other" })[answer.trim()] || "";
}
var meridianVideoState = null;
async function openMeridianVideo(sessionId, peerId) {
  if (!MERIDIAN_VIDEO_CALLS_ENABLED) return;
  if (!user) { openSign(); return; }
  var dialog = document.getElementById("meridianVideoDialog"), peersRoot = document.getElementById("meridianVideoPeers");
  if (!dialog || meridianVideoState) return;
  dialog.dataset.sessionId = sessionId; dialog.dataset.peerId = peerId || "";
  dialog.showModal(); peersRoot.innerHTML = '<p class="meridian-video-status">Preparing your private call…</p>';
  try {
    var room = await supabaseClient.functions.invoke("meridian-create-room", { body: { sessionId: sessionId } });
    if (room.error || !room.data || room.data.error) throw new Error(room.data && room.data.error || authErrorText(room.error));
    var token = await supabaseClient.functions.invoke("meridian-video-token", { body: { sessionId: sessionId } });
    if (token.error || !token.data || token.data.error) throw new Error(token.data && token.data.error || authErrorText(token.error));
    var sdk = await import("https://cdn.skypack.dev/@100mslive/hms-video-store@0.15.4");
    var manager = new sdk.HMSReactiveStore(); manager.triggerOnSubscribe();
    var store = manager.getStore(), actions = manager.getHMSActions(), tiles = new Map();
    meridianVideoState = { actions: actions, store: store, tiles: tiles, sdk: sdk };
    peersRoot.innerHTML = "";
    function renderPeers() {
      var peers = store.getState(sdk.selectPeers) || [];
      tiles.forEach(function (tile, peerId) { if (!peers.some(function (peer) { return peer.id === peerId; })) { tile.unsubscribe(); if (tile.trackId) actions.detachVideo(tile.trackId, tile.video); tile.root.remove(); tiles.delete(peerId); } });
      peers.forEach(function (peer) {
        if (tiles.has(peer.id)) return;
        var root = document.createElement("article"), video = document.createElement("video"), name = document.createElement("b");
        root.className = "meridian-video-tile"; video.autoplay = true; video.playsInline = true; video.muted = !!peer.isLocal;
        name.textContent = peer.name || (peer.isLocal ? "You" : "Learner"); root.append(video, name); peersRoot.append(root);
        var tile = { root: root, video: video, trackId: null, unsubscribe: null };
        tile.unsubscribe = store.subscribe(function (track) { var next = track && track.id || null; if (next === tile.trackId) return; if (tile.trackId) actions.detachVideo(tile.trackId, video); if (next) actions.attachVideo(next, video); tile.trackId = next; }, sdk.selectVideoTrackByPeerID(peer.id));
        tiles.set(peer.id, tile);
      });
      if (!peers.length) peersRoot.innerHTML = '<p class="meridian-video-status">Waiting for the other person to join. Your camera and microphone start off.</p>';
    }
    var unsubscribePeers = store.subscribe(renderPeers, sdk.selectPeers);
    meridianVideoState.unsubscribePeers = unsubscribePeers;
    await actions.join({ userName: token.data.userName || user.n || "Meridian member", authToken: token.data.authToken, settings: { isAudioMuted: true, isVideoMuted: true } });
    document.getElementById("meridianVideoTitle").textContent = "Bearings call · " + (user.n || "Meridian");
  } catch (error) {
    peersRoot.innerHTML = '<p class="meridian-video-status">' + esc(error.message || "Could not connect to the call.") + '</p>';
    if (meridianVideoState) { try { await meridianVideoState.actions.leave(); } catch (_) {} meridianVideoState = null; }
  }
}
async function leaveMeridianVideo() {
  if (meridianVideoState) {
    var state = meridianVideoState; meridianVideoState = null;
    try { await state.actions.leave(); } catch (_) {}
    if (state.unsubscribePeers) state.unsubscribePeers();
    state.tiles.forEach(function (tile) { tile.unsubscribe(); if (tile.trackId) state.actions.detachVideo(tile.trackId, tile.video); });
  }
  document.getElementById("meridianVideoPeers").innerHTML = "";
  if (document.getElementById("meridianVideoDialog").open) document.getElementById("meridianVideoDialog").close();
}
document.getElementById("meridianVideoClose").addEventListener("click", leaveMeridianVideo);
document.getElementById("meridianLeaveVideo").addEventListener("click", leaveMeridianVideo);
document.getElementById("meridianReportVideo").addEventListener("click", function () {
  var dialog = document.getElementById("meridianVideoDialog");
  submitMeridianReport({ userId: dialog.dataset.peerId || null, details: "Report submitted during Bearings call " + (dialog.dataset.sessionId || "") });
});
document.getElementById("meridianVideoDialog").addEventListener("cancel", function (event) { event.preventDefault(); leaveMeridianVideo(); });
document.getElementById("meridianMuteAudio").addEventListener("click", async function () { if (!meridianVideoState) return; var enabled = !meridianVideoState.store.getState(meridianVideoState.sdk.selectIsLocalAudioEnabled); await meridianVideoState.actions.setLocalAudioEnabled(enabled); this.textContent = enabled ? "Mute microphone" : "Turn microphone on"; });
document.getElementById("meridianMuteVideo").addEventListener("click", async function () { if (!meridianVideoState) return; var enabled = !meridianVideoState.store.getState(meridianVideoState.sdk.selectIsLocalVideoEnabled); await meridianVideoState.actions.setLocalVideoEnabled(enabled); this.textContent = enabled ? "Turn camera off" : "Turn camera on"; });
async function loadPeerSessionList() {
  var root = document.getElementById("sessionList"); if (!root || !user) return;
  root.innerHTML = '<div class="local-loading">Loading your sessions…</div>';
  var result = await supabaseClient.from("peer_sessions").select("id,connection_id,session_type_id,learner_id,mentor_id,starts_at,ends_at,timezone,status,learner_note,mentor_note,payment_status,price_inr,learner:profiles!peer_sessions_learner_id_fkey(display_name),mentor:profiles!peer_sessions_mentor_id_fkey(display_name)").order("starts_at", { ascending: true }).limit(100);
  if (result.error) { root.innerHTML = '<div class="community-empty">Could not load sessions: ' + esc(authErrorText(result.error)) + '</div>'; return; }
  var rows = result.data || [];
  if (!rows.length) { root.innerHTML = '<div class="community-empty">No booked sessions yet. Choose a verified mentor to request a time.</div>'; return; }
  var now = Date.now(); rows.sort(function(a,b){return new Date(a.starts_at)-new Date(b.starts_at);});
  // Keep a confirmed session in the visible Upcoming list for its full duration.
  // Otherwise a session already underway gets tucked into the collapsed history,
  // hiding its chat button exactly when the participants need it.
  var upcoming = rows.filter(function(row){
    if (row.status === "confirmed") return new Date(row.ends_at).getTime() >= now;
    return row.status === "pending" && new Date(row.starts_at).getTime() >= now;
  });
  root.innerHTML = '<h3>Upcoming</h3>' + (upcoming.length ? upcoming.map(peerSessionRowMarkup).join("") : '<p class="muted">No upcoming sessions.</p>');
  root.querySelectorAll("[data-session-unlock-at]").forEach(function (button) {
    var delay = Number(button.dataset.sessionUnlockAt) - Date.now();
    var unlock = function () {
      if (!button.isConnected) return;
      var actionGroup = button.closest(".session-actions");
      if (!actionGroup) return;
      button.disabled = false;
      button.removeAttribute("data-session-unlock-at");
      button.removeAttribute("title");
      var note = actionGroup.querySelector('[data-session-action-note="' + button.dataset.sessionAction + '"]');
      if (note) note.remove();
    };
    if (delay <= 0) unlock();
    else window.setTimeout(unlock, delay + 2000);
  });
}
async function loadPeerSessionHistory() {
  var root = document.getElementById("sessionHistory");
  if (!root) return;
  if (!user) { root.innerHTML = '<div class="community-empty">Sign in to view your session history.</div><a class="btn ghost" href="#me">My page</a>'; return; }
  var result = await supabaseClient.from("peer_sessions").select("id,connection_id,session_type_id,learner_id,mentor_id,starts_at,ends_at,timezone,status,learner_note,mentor_note,payment_status,price_inr,learner:profiles!peer_sessions_learner_id_fkey(display_name),mentor:profiles!peer_sessions_mentor_id_fkey(display_name)").order("starts_at", { ascending: false }).limit(100);
  if (result.error) { root.innerHTML = '<div class="community-empty">Could not load session history: ' + esc(authErrorText(result.error)) + '</div>'; return; }
  var now = Date.now();
  var historyRows = (result.data || []).filter(function (row) {
    var upcoming = row.status === "confirmed" ? new Date(row.ends_at).getTime() >= now : row.status === "pending" && new Date(row.starts_at).getTime() >= now;
    return !upcoming;
  });
  if (!historyRows.length) { root.innerHTML = '<div class="community-empty">No session history yet.</div>'; return; }
  var recent = historyRows.slice(0, 5), older = historyRows.slice(5);
  root.innerHTML = recent.map(peerSessionRowMarkup).join("") + (older.length ? '<details class="session-history-more"><summary>Show ' + older.length + ' older sessions</summary><div class="session-history-older">' + older.map(peerSessionRowMarkup).join("") + '</div></details>' : '');
}
async function loadPeerSettingsPage() {
  var account = document.getElementById("accountSettingsBody"), mentor = document.getElementById("mentorSettingsPanel"), mentorBody = document.getElementById("mentorSettingsBody");
  if (!account) return;
  account.innerHTML = '<div class="local-loading">Loading your account settings…</div>';
  if (!user) { account.innerHTML = '<p class="muted">Sign in to manage your account settings.</p><button class="btn" type="button" data-settings-signin>Sign in</button>'; if (mentor) mentor.hidden = true; await loadPeerSessionHistory(); return; }
  var guardianStateResult = user.safetySchemaAvailable && supabaseClient ? await supabaseClient.rpc("meridian_guardian_consent_status") : null;
  var guardianState = guardianStateResult && !guardianStateResult.error ? guardianStateResult.data || {} : {};
  if (guardianState.status === "confirmed") {
    user.safety = user.safety || {};
    user.safety.guardian_consent_verified_at = guardianState.confirmed_at || user.safety.guardian_consent_verified_at || new Date().toISOString();
  }
  var guardianStateText = guardianState.status === "confirmed" ? "Parent or guardian confirmation is recorded." : guardianState.status === "pending" && guardianState.email_status === "sent" ? "Meridian emailed your parent or guardian. Ask them to check their inbox and confirm." : guardianState.status === "cancelled" ? "The request was cancelled. You can send a new confirmation email." : guardianState.status === "expired" || guardianState.status === "superseded" || guardianState.email_status === "failed" ? "The previous guardian email is no longer active. Send a new confirmation email." : "Parent or guardian confirmation is needed before you can post, chat, or book.";
  var safetyNotice = user.safetySchemaAvailable ? '<section class="box"><b>Guardian consent</b><p class="muted" id="guardianConsentStatusText">' + esc(guardianStateText) + '</p>' + (guardianState.status === "confirmed" ? '' : '<button class="btn" type="button" data-guardian-consent-resend>Send or resend guardian email</button>') + '</section>' : '';
  account.innerHTML = '<p><b>' + esc(user.n) + '</b><br>' + esc(user.e) + '<br>' + esc(accountTypeLabel(user.role)) + ' · Class ' + esc(String(user.grade || "—")) + '</p><p class="muted">' + esc((user.location && [user.location.school,user.location.city,user.location.state,user.location.country].filter(Boolean).join(" · ")) || "Add your school and location") + '</p>' + safetyNotice + '<div class="row"><button class="btn ghost" type="button" data-settings-edit-profile>Edit account details</button><label class="btn ghost">Profile photo<input type="file" accept="image/jpeg,image/png,image/webp" data-settings-image="avatar" hidden></label><label class="btn ghost">Banner<input type="file" accept="image/jpeg,image/png,image/webp" data-settings-image="banner" hidden></label></div><section class="account-delete-zone"><h3>Delete account permanently</h3><p class="muted">Remove your Meridian account, verification files, and account data.</p><button class="btn danger" type="button" data-delete-account>Delete my account</button></section>';
  if (mentor) mentor.hidden = !canMentor(user);
  if (canMentor(user) && mentorBody) {
    mentorBody.innerHTML = '<div class="local-loading">Loading mentor settings…</div>';
    var results = await Promise.all([
      supabaseClient.from("tutor_profiles").select("headline,subjects,is_available").eq("user_id", user.id).maybeSingle(),
      supabaseClient.from("tutor_verification_requests").select("id,status,submitted_at,review_feedback").eq("user_id", user.id).order("submitted_at", { ascending: false }).limit(1),
    ]);
    var profile = results[0].data, status = results[1].data && results[1].data[0] || null;
    var verify = results[1].error ? '<p class="err">' + esc(authErrorText(results[1].error)) + '</p>' : tutorVerificationPanel(status);
    mentorBody.innerHTML = verify + '<section class="settings-subsection"><h3>Mentor profile</h3><p class="muted">' + esc(profile && profile.headline || "Create your mentor profile to help learners find you.") + '</p><p class="muted">Guidance areas: ' + esc(profile && profile.subjects ? profile.subjects.join(", ") : "Not set") + '</p><button class="btn ghost" type="button" data-edit-tutor>' + (profile ? 'Edit mentor profile' : 'Create mentor profile') + '</button><label class="availability"><input type="checkbox" data-available ' + (profile && profile.is_available && status && status.status === "verified" ? "checked" : "") + ' ' + (!profile || !status || status.status !== "verified" ? "disabled" : "") + '> Show my profile in mentor search</label></section><section class="settings-subsection"><h3>Achievements and credentials</h3><p class="muted">Reviewed highlights shown on your public mentor profile.</p><button class="btn ghost" type="button" data-manage-achievements>Manage achievements</button></section>';
  }
  await loadPeerSessionHistory();
}
async function loadPeerSessionsPage() {
  var note = document.getElementById("sessionPageNote");
  if (note) note.textContent = !user ? "Sign in to view your booked sessions." : "Your upcoming bookings and session chats appear here.";
  if (!user) {
    var root = document.getElementById("sessionList");
    if (root) root.innerHTML = '<div class="community-empty">Sign in to see your session requests and chats.</div><button type="button" class="btn" data-schedule-signin>Sign in</button>';
    return;
  }
  await loadPeerSessionList();
}
document.getElementById("refreshSessions").addEventListener("click", loadPeerSessionsPage);
document.getElementById("sessionHistory").addEventListener("click", async function(event){
  var button=event.target.closest("[data-session-feedback]"); if(!button)return;
  var stars=window.prompt("Rate the guidance from 1 to 5 stars:"); if(stars===null)return;
  if(!/^[1-5]$/.test(stars.trim())){window.alert("Enter a rating from 1 to 5.");return;}
  var outcome=window.prompt("Was the guidance helpful? Enter 1 for yes, 2 for somewhat, or 3 for no."); if(outcome===null)return;
  var resultValue=({"1":"helpful","2":"somewhat","3":"not_helpful"})[outcome.trim()]; if(!resultValue){window.alert("Choose 1, 2, or 3.");return;}
  var nextStep=window.prompt("What will you try next? (5–500 characters)"); if(nextStep===null)return;
  button.disabled=true;
  var feedback=await supabaseClient.rpc("meridian_submit_session_feedback",{p_session_id:button.dataset.sessionFeedback,p_stars:Number(stars),p_result:resultValue,p_next_step:nextStep.trim()});
  if(feedback.error){window.alert(/duplicate key/i.test(feedback.error.message)?"You already rated this Bearings call.":authErrorText(feedback.error));button.disabled=false;return;}
  button.textContent="Feedback sent";
});
document.getElementById("sessionList").addEventListener("click", async function(event){
  if (event.target.closest("[data-schedule-signin]")) { openSign(); return; }
  var videoButton=event.target.closest("[data-video-session]"); if(videoButton){videoButton.disabled=true;await openMeridianVideo(videoButton.dataset.videoSession,videoButton.dataset.videoPeer);videoButton.disabled=false;return;}
  var chatButton=event.target.closest("[data-session-chat]"); if(chatButton){openSessionChat(chatButton.dataset.sessionChat);return;}
  var feedbackButton=event.target.closest("[data-session-feedback]");
  if(feedbackButton){
    var stars=window.prompt("Rate the guidance from 1 to 5 stars:"); if(stars===null)return;
    if(!/^[1-5]$/.test(stars.trim())){window.alert("Enter a rating from 1 to 5.");return;}
    var outcome=window.prompt("Was the guidance helpful? Enter 1 for yes, 2 for somewhat, or 3 for no."); if(outcome===null)return;
    var resultValue=({"1":"helpful","2":"somewhat","3":"not_helpful"})[outcome.trim()]; if(!resultValue){window.alert("Choose 1, 2, or 3.");return;}
    var nextStep=window.prompt("What will you try next? (5–500 characters)"); if(nextStep===null)return;
    feedbackButton.disabled=true;
    var feedback=await supabaseClient.rpc("meridian_submit_session_feedback",{p_session_id:feedbackButton.dataset.sessionFeedback,p_stars:Number(stars),p_result:resultValue,p_next_step:nextStep.trim()});
    if(feedback.error){window.alert(/duplicate key/i.test(feedback.error.message)?"You already rated this Bearings call.":authErrorText(feedback.error));feedbackButton.disabled=false;return;}
    feedbackButton.textContent="Feedback sent";
    return;
  }
  var button=event.target.closest("[data-session-action]"); if(!button)return;
  var action=button.dataset.sessionAction, declineReason=null;
  if(action === "declined") { declineReason=askMeridianDeclineReason(); if(declineReason===null)return; if(!declineReason){window.alert("Choose 1, 2, 3, or 4.");return;} }
  button.disabled=true;
  var result=await supabaseClient.functions.invoke("meridian-session-action",{body:{sessionId:button.dataset.sessionId,action:action,declineReason:declineReason}});
  if(result.error || result.data && result.data.error)window.alert(await functionResultErrorText(result)); await loadPeerSessionList();
});
document.getElementById("settings").addEventListener("click", function (event) {
  if (event.target.closest("[data-delete-account]")) {
    var deleteDialog = document.getElementById("deleteAccountDialog");
    document.getElementById("deleteAccountPhrase").value = "";
    document.getElementById("deleteAccountStatus").textContent = "";
    document.getElementById("confirmDeleteAccount").disabled = true;
    if (deleteDialog && !deleteDialog.open) deleteDialog.showModal();
    document.getElementById("deleteAccountPhrase").focus();
    return;
  }
  var chatButton = event.target.closest("[data-session-chat]");
  if (chatButton) openSessionChat(chatButton.dataset.sessionChat);
  if (event.target.closest("[data-settings-signin]")) { openSign(); return; }
  if (event.target.closest("[data-settings-edit-profile]")) { openOnboarding(false); return; }
  if (event.target.closest("[data-edit-tutor]")) { openTutor(); return; }
  if (event.target.closest("[data-manage-achievements]")) { openMentorAchievementManager(); return; }
  if (event.target.closest("[data-start-verification]")) { openTutorVerificationForm(); return; }
});
document.getElementById("settings").addEventListener("change", async function (event) {
  var imageInput = event.target.closest("[data-settings-image]");
  if (imageInput && imageInput.files && imageInput.files[0]) { await uploadProfileImage(imageInput.files[0], imageInput.dataset.settingsImage); imageInput.value = ""; return; }
});
document.getElementById("cancelDeleteAccount").addEventListener("click", function () {
  document.getElementById("deleteAccountDialog").close();
});
document.getElementById("deleteAccountDialog").addEventListener("click", function (event) {
  if (event.target === this) this.close();
});
document.getElementById("deleteAccountDialog").addEventListener("close", function () {
  document.getElementById("deleteAccountPhrase").value = "";
  document.getElementById("deleteAccountStatus").textContent = "";
  document.getElementById("confirmDeleteAccount").disabled = true;
});
document.getElementById("deleteAccountPhrase").addEventListener("input", function () {
  document.getElementById("confirmDeleteAccount").disabled = this.value.trim() !== "DELETE MY ACCOUNT";
});
document.getElementById("confirmDeleteAccount").addEventListener("click", async function () {
  if (!user || this.disabled || document.getElementById("deleteAccountPhrase").value.trim() !== "DELETE MY ACCOUNT") return;
  var button = this, status = document.getElementById("deleteAccountStatus");
  button.disabled = true;
  button.textContent = "Deleting account…";
  status.textContent = "Removing your Meridian data and uploaded files…";
  try {
    var result = await supabaseClient.functions.invoke("meridian-delete-account", { body: { confirmation: "DELETE MY ACCOUNT" } });
    var deleteError = result.data && result.data.error ? result.data.error : "";
    if (result.error) {
      deleteError = result.error.message || "Account deletion failed.";
      if (result.error.context && typeof result.error.context.clone === "function") {
        try { var responseBody = await result.error.context.clone().json(); if (responseBody && responseBody.error) deleteError = responseBody.error; } catch (_) {}
      }
    }
    if (deleteError) throw new Error(deleteError);
    await supabaseClient.auth.signOut({ scope: "local" });
    window.location.hash = "#home";
    window.location.reload();
  } catch (error) {
    status.textContent = error && error.message ? error.message : "Could not delete the account. Try again or contact Meridian support.";
    button.disabled = document.getElementById("deleteAccountPhrase").value.trim() !== "DELETE MY ACCOUNT";
    button.textContent = "Delete permanently";
  }
});
document.querySelectorAll("[data-workspace-switch]").forEach(function (button) { button.addEventListener("click", switchWorkspace); });
document.getElementById("closeBooking").addEventListener("click", function () { document.getElementById("bookingDialog").close(); });
document.getElementById("bookingDialog").addEventListener("click", function (event) { if (event.target === this) this.close(); });

function sessionChatCanSend(session) {
  var now = Date.now();
  return !!(user && session && session.status === "confirmed" && (session.learner_id === user.id || session.mentor_id === user.id) && now >= new Date(session.starts_at).getTime() && now < new Date(session.ends_at).getTime());
}
function sessionCountdown(milliseconds) {
  var total = Math.max(0, Math.floor(milliseconds / 1000));
  var days = Math.floor(total / 86400), hours = Math.floor((total % 86400) / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  if (days) return days + "d " + hours + "h " + minutes + "m";
  return (hours ? String(hours).padStart(2, "0") + ":" : "") + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}
function updateSessionChatComposer() {
  var state = document.getElementById("sessionChatState"), text = document.getElementById("sessionChatText"), file = document.getElementById("sessionChatFile"), send = document.getElementById("sessionChatSend"), participant = document.getElementById("sessionChatParticipant"), timer = document.getElementById("sessionChatTimeRemaining"), cancel = document.getElementById("sessionChatCancel");
  if (!state || !activeChatSession) return;
  var now = Date.now(), start = new Date(activeChatSession.starts_at).getTime(), end = new Date(activeChatSession.ends_at).getTime(), writable = sessionChatCanSend(activeChatSession);
  var isMentor = activeChatSession.mentor_id === user.id, peer = relationRow(isMentor ? activeChatSession.learner : activeChatSession.mentor);
  var peerGrade = isMentor && peer.grade ? "Class " + String(peer.grade).replace(/^Class\s*/i, "") : "";
  if (participant) participant.innerHTML = '<span class="community-kicker">' + (isMentor ? "LEARNER" : "MENTOR") + '</span><b>' + esc(peer.display_name || (isMentor ? "Learner" : "Mentor")) + '</b>' + (peerGrade ? '<span>' + esc(peerGrade) + '</span>' : '');
  if (timer) {
    if (["cancelled", "declined"].includes(activeChatSession.status)) timer.textContent = "Session cancelled";
    else if (["completed", "no_show"].includes(activeChatSession.status) || now >= end) timer.textContent = "Session ended";
    else if (activeChatSession.status === "pending") timer.textContent = "Awaiting mentor confirmation";
    else if (now < start) timer.textContent = "Starts in " + sessionCountdown(start - now);
    else timer.textContent = "Time remaining " + sessionCountdown(end - now);
  }
  if (["cancelled", "declined"].includes(activeChatSession.status)) state.textContent = "This session was cancelled. The chat is read-only.";
  else if (activeChatSession.status === "completed" || activeChatSession.status === "no_show") state.textContent = "This session has ended. You can read its history, but can’t send more messages.";
  else state.textContent = writable ? "Your booked chat is open. Keep it focused on learning; don’t share private contact or home details." : (now < start && activeChatSession.status === "confirmed" ? "This chat opens at " + sessionTime(activeChatSession.starts_at, activeChatSession.timezone) + "." : (activeChatSession.status === "pending" ? "Chat unlocks after the mentor confirms the booking." : (activeChatSession.status === "confirmed" && now < end ? "This chat is temporarily unavailable." : "This session has ended. You can read its history, but can’t send more messages.")));
  if (text) text.disabled = !writable || sessionChatBusy;
  if (file) file.disabled = !writable || sessionChatBusy;
  if (send) send.disabled = !writable || sessionChatBusy;
  if (cancel) { cancel.hidden = !["pending", "confirmed"].includes(activeChatSession.status) || now >= start; cancel.disabled = sessionChatBusy; }
  var close = document.getElementById("sessionChatClose"); if (close) close.disabled = sessionChatBusy;
}
document.getElementById("sessionChatReportToggle").addEventListener("click", function () {
  var panel = document.getElementById("sessionChatReportPanel");
  if (!panel) return;
  panel.hidden = !panel.hidden;
  if (!panel.hidden) document.getElementById("sessionChatReportReason").focus();
});
document.getElementById("sessionChatReportCancel").addEventListener("click", function () {
  var panel = document.getElementById("sessionChatReportPanel");
  panel.hidden = true;
  document.getElementById("sessionChatReportStatus").textContent = "";
});
document.getElementById("sessionChatReportForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!activeChatSession || !user || sessionChatBusy) return;
  var isMentor = activeChatSession.mentor_id === user.id;
  var peerId = isMentor ? activeChatSession.learner_id : activeChatSession.mentor_id;
  var reason = document.getElementById("sessionChatReportReason").value;
  var details = document.getElementById("sessionChatReportDetails").value.trim();
  var status = document.getElementById("sessionChatReportStatus");
  var submit = document.getElementById("sessionChatReportSubmit");
  status.textContent = "Sending privately to the Safety team…";
  submit.disabled = true;
  var result = await submitMeridianReport({ userId: peerId, reason: reason, details: "Bearings session " + activeChatSession.id + (details ? " — " + details : ""), silent: true });
  submit.disabled = false;
  if (!result || result.error) {
    status.textContent = result && result.error ? authErrorText(result.error) : "Sign in again, then try sending the report.";
    return;
  }
  this.reset();
  status.textContent = "Report received. The Safety team will review it and decide whether any action is needed. A report alone does not automatically penalize or block anyone.";
  document.getElementById("sessionChatReportToggle").textContent = "Report sent";
});
function sessionChatTime(value) {
  return new Intl.DateTimeFormat(undefined, { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
async function refreshSessionChatState() {
  if (!activeChatSession || !user || !supabaseClient) return;
  var current = activeChatSession, result = await supabaseClient.from("peer_sessions").select("status,starts_at,ends_at,timezone").eq("id", current.id).maybeSingle();
  if (result.error || !result.data || !activeChatSession || activeChatSession.id !== current.id) return;
  Object.assign(activeChatSession, result.data);
  updateSessionChatComposer();
}
async function openSessionChat(sessionId) {
  if (!user || !supabaseClient) return;
  var result = await supabaseClient.from("peer_sessions").select("id,learner_id,mentor_id,starts_at,ends_at,timezone,status,learner:profiles!peer_sessions_learner_id_fkey(display_name,grade),mentor:profiles!peer_sessions_mentor_id_fkey(display_name,grade)").eq("id", sessionId).maybeSingle();
  if (result.error || !result.data) { window.alert(result.error ? authErrorText(result.error) : "This session could not be found."); return; }
  var row = result.data;
  if (row.learner_id !== user.id && row.mentor_id !== user.id) { window.alert("Only the people in this session can open its chat."); return; }
  activeChatSession = row; sessionChatSignature = ""; sessionChatSignedAt = 0;
  var dialog = document.getElementById("sessionChatDialog"), title = document.getElementById("sessionChatTitle"), subtitle = document.getElementById("sessionChatSubtitle");
  var isMentor = row.mentor_id === user.id, peer = relationRow(isMentor ? row.learner : row.mentor);
  title.textContent = "Chat with " + (peer.display_name || (isMentor ? "Learner" : "Mentor"));
  subtitle.textContent = "Booked 30-minute session · " + sessionChatTime(row.starts_at) + " (India time)";
  var notesPanel = document.getElementById("sessionChatPrivateNotes"), notesEditor = document.getElementById("sessionChatPrivateNoteText");
  notesPanel.hidden = true;
  notesEditor.value = ""; notesEditor.disabled = true; notesEditor.dataset.learnerId = ""; notesEditor.dataset.noteLoaded = ""; notesEditor.dataset.noteDirty = "";
  document.getElementById("sessionChatNotesTitle").textContent = "Notes · " + (peer.display_name || "Student");
  document.getElementById("sessionChatPrivateNoteStatus").textContent = "Notes unlock after the booked chat starts.";
  document.getElementById("sessionChatReportPanel").hidden = true;
  document.getElementById("sessionChatReportForm").reset();
  document.getElementById("sessionChatReportStatus").textContent = "";
  document.getElementById("sessionChatReportToggle").textContent = "Report";
  updateSessionChatComposer();
  if (!dialog.open) dialog.showModal();
  await loadSessionChatMessages();
  if (sessionChatPoll) clearInterval(sessionChatPoll);
  if (sessionChatClock) clearInterval(sessionChatClock);
  sessionChatPoll = setInterval(function () { loadSessionChatMessages(); refreshSessionChatState(); }, 3000);
  sessionChatClock = setInterval(updateSessionChatComposer, 1000);
}
async function loadSessionChatMessages() {
  if (!activeChatSession || !user || !supabaseClient) return;
  var root = document.getElementById("sessionChatMessages");
  var result = await supabaseClient.from("peer_session_messages").select("id,session_id,sender_id,content,attachment_path,attachment_name,attachment_type,created_at").eq("session_id", activeChatSession.id).order("created_at", { ascending: true }).limit(200);
  if (result.error) { root.innerHTML = '<div class="community-empty">Could not load chat: ' + esc(authErrorText(result.error)) + '</div>'; return; }
  var rows = result.data || [];
  if (rows.length && activeChatSession && activeChatSession.mentor_id === user.id) await loadMentorNotesIntoChat(activeChatSession);
  var signature = rows.map(function (row) { return row.id + ":" + row.created_at; }).join("|");
  if (signature === sessionChatSignature && Date.now() - sessionChatSignedAt < 7 * 60 * 1000) return;
  sessionChatSignature = signature; sessionChatSignedAt = Date.now();
  var messages = await Promise.all(rows.map(async function (row) {
    var signedUrl = "";
    if (row.attachment_path) {
      var signed = await supabaseClient.storage.from("session-chat-files").createSignedUrl(row.attachment_path, 600);
      if (!signed.error && signed.data) signedUrl = signed.data.signedUrl;
    }
    var attachment = "";
    if (signedUrl && row.attachment_type && row.attachment_type.indexOf("image/") === 0) attachment = '<button class="session-chat-attachment-preview" type="button" data-view-chat-attachment="image" data-attachment-url="' + esc(signedUrl) + '" data-attachment-name="' + esc(row.attachment_name || "Shared image") + '"><img src="' + esc(signedUrl) + '" alt="' + esc(row.attachment_name || "Shared image") + '"><span>' + esc(row.attachment_name || "Image") + '</span></button>';
    else if (signedUrl) attachment = '<button class="session-chat-attachment-preview session-chat-pdf-preview" type="button" data-view-chat-attachment="pdf" data-attachment-url="' + esc(signedUrl) + '" data-attachment-name="' + esc(row.attachment_name || "Shared PDF") + '">📄 <span>' + esc(row.attachment_name || "View PDF") + '</span></button>';
    else if (row.attachment_path) attachment = '<span class="muted">Attachment unavailable</span>';
    var senderLabel = "You";
    if (row.sender_id !== user.id) {
      var otherProfile = row.sender_id === activeChatSession.mentor_id ? relationRow(activeChatSession.mentor) : relationRow(activeChatSession.learner);
      senderLabel = otherProfile.display_name || "Session participant";
    }
    return '<article class="session-chat-message' + (row.sender_id === user.id ? ' mine' : '') + '"><b>' + esc(senderLabel) + '</b><time>' + esc(sessionChatTime(row.created_at)) + '</time>' + (row.content ? '<p>' + esc(row.content) + '</p>' : '') + attachment + '</article>';
  }));
  root.innerHTML = messages.join("") || '<div class="community-empty">No messages yet. Use this booked time to work through a study question together.</div>';
  root.scrollTop = root.scrollHeight;
  updateSessionChatComposer();
}
async function loadMentorNotesIntoChat(session) {
  if (!session || !user || session.mentor_id !== user.id || !mentorNotesSessionHasStarted(session)) return;
  var panel = document.getElementById("sessionChatPrivateNotes"), editor = document.getElementById("sessionChatPrivateNoteText"), status = document.getElementById("sessionChatPrivateNoteStatus");
  panel.hidden = false;
  if (editor.dataset.learnerId === session.learner_id && editor.dataset.noteLoaded === "1") return;
  editor.value = ""; editor.disabled = true; editor.dataset.learnerId = session.learner_id; editor.dataset.noteLoaded = ""; editor.dataset.noteDirty = "";
  var ensured = await ensureMentorStudentNotesRecord(session);
  if (!activeChatSession || activeChatSession.id !== session.id) return;
  if (!ensured) { status.textContent = "Private notes could not be started. Check that the mentor notes database update has been applied."; return; }
  await loadMentorStudentNoteEditor(editor, status, session.learner_id);
}
document.getElementById("sessionChatDialog").addEventListener("close", function () {
  if (sessionChatPoll) clearInterval(sessionChatPoll);
  if (sessionChatClock) clearInterval(sessionChatClock);
  var noteEditor = document.getElementById("sessionChatPrivateNoteText"), noteStatus = document.getElementById("sessionChatPrivateNoteStatus");
  saveMentorStudentNoteEditor(noteEditor, noteStatus).finally(function () {
    noteEditor.value = ""; noteEditor.disabled = true; noteEditor.dataset.learnerId = ""; noteEditor.dataset.noteLoaded = ""; noteEditor.dataset.noteDirty = "";
    document.getElementById("sessionChatPrivateNotes").hidden = true;
  });
  sessionChatPoll = null; sessionChatClock = null; activeChatSession = null; sessionChatSignature = "";
});
document.getElementById("sessionChatDialog").addEventListener("cancel", function (event) { event.preventDefault(); closeSessionChatSafely(); });
document.getElementById("sessionChatClose").addEventListener("click", closeSessionChatSafely);
document.getElementById("sessionChatMessages").addEventListener("click", function (event) {
  var preview = event.target.closest("[data-view-chat-attachment]");
  if (!preview) return;
  var viewer = document.getElementById("sessionChatAttachmentViewer"), image = document.getElementById("sessionChatAttachmentImage"), pdf = document.getElementById("sessionChatAttachmentPdf");
  document.getElementById("sessionChatAttachmentTitle").textContent = preview.dataset.attachmentName || "Shared attachment";
  image.hidden = preview.dataset.viewChatAttachment !== "image";
  pdf.hidden = preview.dataset.viewChatAttachment !== "pdf";
  if (!image.hidden) image.src = preview.dataset.attachmentUrl;
  if (!pdf.hidden) pdf.src = preview.dataset.attachmentUrl;
  viewer.showModal();
});
document.getElementById("sessionChatAttachmentClose").addEventListener("click", function () { document.getElementById("sessionChatAttachmentViewer").close(); });
document.getElementById("sessionChatAttachmentViewer").addEventListener("click", function (event) { if (event.target === this) this.close(); });
document.getElementById("sessionChatAttachmentViewer").addEventListener("close", function () {
  document.getElementById("sessionChatAttachmentImage").removeAttribute("src");
  document.getElementById("sessionChatAttachmentPdf").removeAttribute("src");
});
document.getElementById("sessionChatText").addEventListener("keydown", function (event) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  document.getElementById("sessionChatForm").requestSubmit();
});
document.getElementById("sessionChatFile").addEventListener("change", function () {
  var fileName = document.getElementById("sessionChatFileName"), file = this.files && this.files[0];
  fileName.textContent = file ? file.name : "Photos optimized before upload · files up to 10 MB";
  fileName.title = file ? file.name : "";
});
document.getElementById("sessionChatCancel").addEventListener("click", async function () {
  if (!activeChatSession || !user || sessionChatBusy || !["pending", "confirmed"].includes(activeChatSession.status)) return;
  if (!window.confirm("Cancel this booked session? The chat will become read-only for both people.")) return;
  var button = this, sessionId = activeChatSession.id;
  sessionChatBusy = true;
  updateSessionChatComposer();
  var result = await supabaseClient.functions.invoke("meridian-session-action", { body: { sessionId: sessionId, action: "cancelled" } });
  if (result.error || result.data && result.data.error) { document.getElementById("sessionChatStatus").textContent = authErrorText(result.error || {message:result.data.error}); sessionChatBusy = false; updateSessionChatComposer(); return; }
  activeChatSession.status = "cancelled";
  document.getElementById("sessionChatStatus").textContent = "Session cancelled. The chat is now read-only.";
  sessionChatBusy = false;
  updateSessionChatComposer();
  await loadPeerSessionList();
});
document.getElementById("sessionChatForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!activeChatSession || !sessionChatCanSend(activeChatSession) || sessionChatBusy) return;
  var sendingSession = activeChatSession, text = document.getElementById("sessionChatText"), picker = document.getElementById("sessionChatFile"), status = document.getElementById("sessionChatStatus"), body = text.value.trim(), file = picker.files && picker.files[0];
  if (!body && !file) { status.textContent = "Write a message or choose a file first."; return; }
  if (body.length > 2000) { status.textContent = "Messages can be up to 2,000 characters."; return; }
  if (meridianContactWarning(body)) { status.textContent = "For safety, remove phone numbers, emails, links, and social handles from chat."; text.focus(); return; }
  var allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (file && (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024)) { status.textContent = "Choose a JPG, PNG, WebP, or PDF up to 10 MB."; return; }
  sessionChatBusy = true; updateSessionChatComposer(); status.textContent = "Sending…";
  var path = null, uploadError = null, uploadFile = file;
  try {
    if (file) {
      if (file.type.indexOf("image/") === 0) { status.textContent = "Optimizing image…"; uploadFile = await optimizeMeridianImage(file, 1800); }
      var safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-140) || "study-file";
      path = sendingSession.id + "/" + user.id + "/" + Date.now() + "_" + safeName;
      var uploaded = await supabaseClient.storage.from("session-chat-files").upload(path, uploadFile, { contentType: uploadFile.type, upsert: false });
      if (uploaded.error) throw uploaded.error;
    }
    var inserted = await supabaseClient.from("peer_session_messages").insert({ session_id: sendingSession.id, sender_id: user.id, content: body, attachment_path: path, attachment_name: file ? uploadFile.name.slice(0, 180) : null, attachment_type: file ? uploadFile.type : null });
    if (inserted.error) throw inserted.error;
    text.value = ""; picker.value = ""; document.getElementById("sessionChatFileName").textContent = "Photos optimized before upload · files up to 10 MB"; document.getElementById("sessionChatFileName").title = ""; status.textContent = "Sent."; if (activeChatSession && activeChatSession.id === sendingSession.id) { sessionChatSignature = ""; await loadSessionChatMessages(); }
  } catch (error) {
    uploadError = error;
    if (path) await supabaseClient.storage.from("session-chat-files").remove([path]);
    status.textContent = authErrorText(uploadError);
  } finally { sessionChatBusy = false; updateSessionChatComposer(); }
});
function scheduleManagerMarkup() {
  return '<div class="schedule-manage"><div class="social-feed-title"><div><span class="community-kicker">MENTOR TOOLS</span><h2>Unavailable times</h2></div></div><p class="muted">Meridian sets 30-minute Bearings call slots every day from 8:00 AM to midnight IST, with the last start at 11:30 PM. Block any time you cannot meet.</p><form class="schedule-form" data-schedule-form="block"><label>Block from (IST)<input name="starts_at" type="datetime-local" required></label><label>Until (IST)<input name="ends_at" type="datetime-local" required></label><button class="btn" type="submit">Block time</button></form><div id="blockedTimeList" class="schedule-manage-list"></div><div id="scheduleManageMessage" class="social-message" role="status"></div></div>';
}
async function loadMentorScheduleControls() {
  var root=document.getElementById("blockedTimeList"); if(!root||!user)return;
  root.innerHTML='<div class="local-loading">Loading blocked times…</div>';
  var result=await supabaseClient.from("peer_blocked_times").select("id,starts_at,ends_at,timezone").eq("mentor_id",user.id).gte("ends_at",new Date().toISOString()).order("starts_at").limit(20);
  root.innerHTML=result.error?'<span>'+esc(authErrorText(result.error))+'</span>':(result.data||[]).map(function(row){return '<div>Unavailable · '+esc(sessionTime(row.starts_at,row.timezone))+' to '+esc(sessionTime(row.ends_at,row.timezone))+' <button class="act" data-schedule-delete="block" data-id="'+esc(row.id)+'">Remove</button></div>';}).join("")||"No blocked times.";
}
document.getElementById("dashboard").addEventListener("submit",async function(event){
  var form=event.target.closest("[data-schedule-form]"); if(!form)return; event.preventDefault(); if(!user)return;
  var data=new FormData(form), row={mentor_id:user.id,starts_at:zonedInputToIso(data.get("starts_at"),"Asia/Kolkata"),ends_at:zonedInputToIso(data.get("ends_at"),"Asia/Kolkata"),timezone:"Asia/Kolkata",label:"Unavailable"};
  if(!row.starts_at||!row.ends_at||row.starts_at>=row.ends_at){document.getElementById("scheduleManageMessage").textContent="Choose an end time after the start time.";return;}
  var result=await supabaseClient.from("peer_blocked_times").insert(row);var msg=document.getElementById("scheduleManageMessage");msg.textContent=result.error?authErrorText(result.error):"Those times are now blocked.";if(!result.error){form.reset();await loadMentorScheduleControls();}
});
document.getElementById("dashboard").addEventListener("click",async function(event){var button=event.target.closest("[data-schedule-delete]");if(!button)return;var result=await supabaseClient.from("peer_blocked_times").delete().eq("id",button.dataset.id).eq("mentor_id",user.id);if(result.error)window.alert(authErrorText(result.error));await loadMentorScheduleControls();});
function tutorVerificationPanel(status) {
  if (Number(user && user.grade) < 9 || Number(user && user.grade) > 12) return '<section class="box verify-status"><b>Finish your class details</b><p class="muted">Set your class before submitting mentor verification.</p></section>';
  if (status && status.status === "verified") {
    var noticeKey = "meridianVerifiedNoticeSeen:" + user.id;
    try {
      if (window.localStorage.getItem(noticeKey) === "1" || window.localStorage.getItem("peerConnectVerifiedNoticeSeen:" + user.id) === "1") {
        window.localStorage.setItem(noticeKey, "1");
        window.localStorage.removeItem("peerConnectVerifiedNoticeSeen:" + user.id);
        return "";
      }
      window.localStorage.setItem(noticeKey, "1");
    } catch (_localNoticeError) {
      try {
        if (window.sessionStorage.getItem(noticeKey) === "1" || window.sessionStorage.getItem("peerConnectVerifiedNoticeSeen:" + user.id) === "1") return "";
        window.sessionStorage.setItem(noticeKey, "1");
      } catch (_sessionNoticeError) {}
    }
    return '<section class="box verify-status"><b><span class="verify-badge">Verified</span> Your mentor profile is approved</b><p class="muted">Your profile can appear in mentor search while availability is on.</p></section>';
  }
  if (status && status.status === "pending") return '<section class="box verify-status"><b>Verification pending</b><p class="muted">Your school ID and fee receipt are private. A reviewer will check them before your mentor profile becomes visible.</p></section>';
  if (status && status.status === "rejected") return '<section class="box verify-status"><b>Verification not approved</b><p class="muted">' + esc(status.review_feedback || "Your application was not approved. No reason was recorded for this decision. Contact connectpeer00@gmail.com if you need clarification.") + '</p><p class="muted">Review the feedback before submitting a new application.</p><button class="btn" data-start-verification>Submit a new application</button></section>';
  return '<section class="box verify-status"><b>Verify your mentor profile</b><p class="muted">Mentors from every class submit a school ID and fee receipt. A trusted reviewer checks your identity, class, and school before approving your profile. Files stay private and are removed after review.</p><button class="btn" data-start-verification>Submit for review</button></section>';
}
async function loadMeridianFinancialLedger(target, adminView) {
  if (!target || !user) return;
  var result = await supabaseClient.rpc("meridian_financial_ledger", { p_mentor_id: adminView ? null : user.id });
  if (result.error) { target.innerHTML = '<p class="muted">Settlement ledger needs the latest Meridian database migration.</p>'; return; }
  var rows = result.data || [];
  if (!rows.length) { target.innerHTML = '<p class="muted">No paid bookings are in the ledger yet.</p>'; return; }
  var totals = rows.reduce(function (sum, row) { sum.gross += Number(row.gross_inr || 0); sum.fee += Number(row.platform_fee_inr || 0); sum.mentor += Number(row.mentor_amount_inr || 0); return sum; }, { gross: 0, fee: 0, mentor: 0 });
  var statusNames = { awaiting_capture: "Awaiting payment", captured: "Payment captured · call not completed", waiting_for_completion: "Awaiting call completion", payout_pending: "Ready for manual settlement", paid: "Marked paid", refund_pending: "Refund in progress", refunded: "Refunded", payout_setup_required: "Payout setup needed" };
  target.innerHTML = '<div class="dash-stats"><div class="dash-stat"><b>₹' + totals.gross.toFixed(2) + '</b><span>Session revenue</span></div><div class="dash-stat"><b>₹' + totals.fee.toFixed(2) + '</b><span>Meridian fee</span></div><div class="dash-stat"><b>₹' + totals.mentor.toFixed(2) + '</b><span>Mentor share</span></div></div><div class="session-history-list">' + rows.slice(0, 20).map(function (row) {
    return '<article class="session-row"><b>' + (adminView ? esc(row.mentor_name || "Meridian Mentor") + ' · ' : '') + '₹' + Number(row.gross_inr).toFixed(2) + ' session</b><p>' + esc(sessionTime(row.starts_at, "Asia/Kolkata")) + ' · Meridian ₹' + Number(row.platform_fee_inr).toFixed(2) + ' · Mentor ₹' + Number(row.mentor_amount_inr).toFixed(2) + '</p><span class="muted">' + esc(statusNames[row.payout_status] || row.payout_status) + '</span></article>';
  }).join("") + '</div><p class="muted">Earnings are recorded for manual settlement. Meridian does not send automatic mentor payouts.</p>';
}
function mentorNotesPairKey(mentorId, learnerId) { return mentorId + ":" + learnerId; }
function mentorNotesSessionHasStarted(session) {
  return !!session && session.starts_at && new Date(session.starts_at).getTime() <= Date.now() && ["confirmed", "completed", "no_show", "cancelled"].includes(session.status);
}
async function ensureMentorStudentNotesRecord(session) {
  if (!user || !canMentor(user) || !session || session.mentor_id !== user.id || !mentorNotesSessionHasStarted(session) || !supabaseClient) return false;
  var pairKey = mentorNotesPairKey(user.id, session.learner_id);
  if (mentorNotesEnsuredPairs.has(pairKey)) return true;
  if (mentorNotesEnsurePending[pairKey]) return mentorNotesEnsurePending[pairKey];
  mentorNotesEnsurePending[pairKey] = (async function () {
    try {
      var result = await supabaseClient.from("mentor_student_notes").upsert(
        { mentor_id: user.id, learner_id: session.learner_id, note: "" },
        { onConflict: "mentor_id,learner_id", ignoreDuplicates: true }
      );
      if (!result.error) mentorNotesEnsuredPairs.add(pairKey);
      return !result.error;
    } catch (_notesEnsureError) {
      return false;
    } finally {
      delete mentorNotesEnsurePending[pairKey];
    }
  })();
  return mentorNotesEnsurePending[pairKey];
}
async function loadMentorStudentNoteEditor(editor, status, learnerId) {
  if (!editor || !status || !user || !canMentor(user) || !learnerId || !supabaseClient) return false;
  editor.disabled = true;
  editor.value = "";
  editor.dataset.learnerId = learnerId;
  editor.dataset.noteLoaded = "";
  status.textContent = "Loading private notes…";
  var result = await supabaseClient.from("mentor_student_notes").select("note,updated_at").eq("mentor_id", user.id).eq("learner_id", learnerId).maybeSingle();
  if (result.error) {
    status.textContent = "Could not load private notes: " + authErrorText(result.error);
    return false;
  }
  editor.value = result.data && result.data.note || "";
  editor.dataset.noteLoaded = "1";
  editor.disabled = false;
  status.textContent = result.data ? "Saved privately · only you can see this" : "Add a note for your next session.";
  return true;
}
async function saveMentorStudentNoteEditor(editor, status) {
  if (!editor || !status || !editor.dataset.learnerId || editor.dataset.noteLoaded !== "1" || !user || !canMentor(user) || !supabaseClient) return false;
  var timer = mentorNotesSaveTimers.get(editor);
  if (timer) { clearTimeout(timer); mentorNotesSaveTimers.delete(editor); }
  if (editor.dataset.noteDirty !== "1") return true;
  if (editor._mentorNotesSaving) {
    editor._mentorNotesSaveAgain = true;
    return editor._mentorNotesSavePromise;
  }
  editor._mentorNotesSaving = true;
  editor._mentorNotesSavePromise = (async function () {
    var saved = true;
    do {
      editor._mentorNotesSaveAgain = false;
      var text = editor.value, learnerId = editor.dataset.learnerId, mentorId = user.id;
      if (text.length > 12000) { status.textContent = "Notes can be up to 12,000 characters."; saved = false; break; }
      status.textContent = "Saving privately…";
      var result = await supabaseClient.from("mentor_student_notes").upsert(
        { mentor_id: mentorId, learner_id: learnerId, note: text },
        { onConflict: "mentor_id,learner_id" }
      );
      if (result.error) { status.textContent = "Could not save private notes: " + authErrorText(result.error); saved = false; break; }
      if (editor.value !== text) editor._mentorNotesSaveAgain = true;
      else { editor.dataset.noteDirty = ""; status.textContent = "Saved privately · only you can see this"; }
    } while (editor._mentorNotesSaveAgain && editor.isConnected);
    editor._mentorNotesSaving = false;
    editor._mentorNotesSavePromise = null;
    return saved;
  })();
  return editor._mentorNotesSavePromise;
}
function scheduleMentorStudentNoteSave(editor) {
  var status = document.getElementById(editor.dataset.statusTarget);
  if (!status || editor.disabled || editor.dataset.noteLoaded !== "1") return;
  editor.dataset.noteDirty = "1";
  status.textContent = "Unsaved changes…";
  var prior = mentorNotesSaveTimers.get(editor);
  if (prior) clearTimeout(prior);
  mentorNotesSaveTimers.set(editor, setTimeout(function () { saveMentorStudentNoteEditor(editor, status); }, 700));
}
document.addEventListener("input", function (event) {
  var editor = event.target.closest && event.target.closest("[data-mentor-note-editor]");
  if (editor) scheduleMentorStudentNoteSave(editor);
});
async function openMentorStudentNotesDialog(learnerId, learnerName) {
  if (!user || !canMentor(user) || !supabaseClient || !learnerId) return;
  var dialog = document.getElementById("mentorStudentNotesDialog"), editor = document.getElementById("mentorStudentNoteText"), status = document.getElementById("mentorStudentNoteStatus");
  document.getElementById("mentorStudentNotesTitle").textContent = "Notes · " + (learnerName || "Student");
  document.getElementById("mentorStudentNotesSubtitle").textContent = "Private notes for your mentoring relationship with " + (learnerName || "this student") + ".";
  if (!dialog.open) dialog.showModal();
  await loadMentorStudentNoteEditor(editor, status, learnerId);
  editor.focus();
}
async function closeMentorStudentNotesDialog() {
  var dialog = document.getElementById("mentorStudentNotesDialog"), editor = document.getElementById("mentorStudentNoteText"), status = document.getElementById("mentorStudentNoteStatus");
  var saved = await saveMentorStudentNoteEditor(editor, status);
  if (saved && dialog.open) dialog.close();
}
document.getElementById("mentorStudentNotesClose").addEventListener("click", closeMentorStudentNotesDialog);
document.getElementById("mentorStudentNotesDialog").addEventListener("cancel", function (event) {
  event.preventDefault();
  closeMentorStudentNotesDialog();
});
document.getElementById("mentorStudentNotesDialog").addEventListener("close", function () {
  var editor = document.getElementById("mentorStudentNoteText");
  editor.value = ""; editor.disabled = true; editor.dataset.learnerId = ""; editor.dataset.noteLoaded = ""; editor.dataset.noteDirty = "";
});
async function closeSessionChatSafely() {
  var dialog = document.getElementById("sessionChatDialog"), editor = document.getElementById("sessionChatPrivateNoteText"), status = document.getElementById("sessionChatPrivateNoteStatus");
  if (sessionChatBusy) return;
  var saved = editor.dataset.noteDirty === "1" ? await saveMentorStudentNoteEditor(editor, status) : true;
  if (saved && dialog.open) dialog.close();
}
async function loadMentorStudentNotesDashboard() {
  var root = document.getElementById("mentorStudentNotesList");
  if (!root || !user || !canMentor(user) || !supabaseClient) return;
  root.innerHTML = '<p class="muted">Loading your private student notes…</p>';
  var notes = await supabaseClient.from("mentor_student_notes").select("learner_id,created_at,updated_at").eq("mentor_id", user.id).order("updated_at", { ascending: false }).limit(200);
  if (notes.error) { root.innerHTML = '<p class="muted">Private notes are unavailable. Apply the mentor notes database update, then refresh.</p>'; return; }
  var rows = notes.data || [];
  if (!rows.length) { root.innerHTML = '<p class="muted">A student appears here after a booked chat has started. Your notes stay private to you.</p>'; return; }
  var learnerIds = Array.from(new Set(rows.map(function (row) { return row.learner_id; })));
  var profiles = await supabaseClient.from("profiles").select("user_id,display_name,grade").in("user_id", learnerIds);
  var profileById = Object.create(null);
  (profiles.data || []).forEach(function (profile) { profileById[profile.user_id] = profile; });
  root.innerHTML = '<div class="mentor-student-notes-table-wrap"><table class="mentor-student-notes-table"><thead><tr><th scope="col">Student</th><th scope="col">Last updated</th><th scope="col">Notes</th></tr></thead><tbody>' + rows.map(function (row) {
    var profile = profileById[row.learner_id] || {};
    var name = profile.display_name || "Student";
    var grade = profile.grade ? " · Class " + profile.grade : "";
    return '<tr><td><b>' + esc(name) + '</b><span class="mentor-student-notes-grade">' + esc(grade) + '</span></td><td>' + esc(sessionChatTime(row.updated_at || row.created_at)) + '</td><td><button class="btn ghost" type="button" data-open-mentor-student-notes data-learner-id="' + esc(row.learner_id) + '" data-learner-name="' + esc(name) + '">Open notes</button></td></tr>';
  }).join("") + '</tbody></table></div>';
}
async function drawTutorDashboard() {
  var body = document.getElementById("tutorDashboardBody");
  if (!body) return;
  if (!canMentor(user)) {
    body.innerHTML = '<div class="box">Choose Mentor or Both to open the mentor dashboard.</div>';
    return;
  }
  body.innerHTML = '<div class="box local-loading">Loading your mentor dashboard…</div>';
  var results = await Promise.all([
    supabaseClient.from("tutor_profiles").select("headline, subjects, is_available").eq("user_id", user.id).maybeSingle(),
    supabaseClient.from("peer_sessions").select("id,learner_id,starts_at,ends_at,timezone,status,learner:profiles!peer_sessions_learner_id_fkey(display_name)").eq("mentor_id", user.id).order("starts_at", { ascending: true }).limit(100),
    supabaseClient.from("tutor_verification_requests").select("status").eq("user_id", user.id).order("submitted_at", { ascending: false }).limit(1),
  ]);
  if (results[0].error || results[1].error || results[2].error) {
    body.innerHTML = '<div class="box err">' + esc(authErrorText(results[0].error || results[1].error || results[2].error)) + '</div>';
    return;
  }
  var profile = results[0].data, sessions = results[1].data || [], verification = (results[2].data || [])[0];
  var now = Date.now();
  var pendingSessions = sessions.filter(function (s) { return s.status === "pending"; });
  var upcomingSessions = sessions.filter(function (s) { return s.status === "confirmed" && new Date(s.ends_at).getTime() >= now; });
  var bookingRows = pendingSessions.length ? pendingSessions.map(function (s) {
    var learner = relationRow(s.learner);
    return '<article class="request-row"><div><b>' + esc(learner.display_name || "Learner") + '</b><p class="muted">30-minute session · ' + esc(sessionTime(s.starts_at, s.timezone)) + '</p></div><div class="row"><button class="btn" data-session-action="confirmed" data-session-id="' + esc(s.id) + '">Accept</button><button class="btn ghost" data-session-action="declined" data-session-id="' + esc(s.id) + '">Decline</button></div></article>';
  }).join("") : '<p class="muted">No booking requests to review.</p>';
  var unavailablePanel = verification && verification.status === "verified"
    ? '<section class="box dashboard-unavailable">' + scheduleManagerMarkup() + '</section>'
    : '<section class="box dashboard-unavailable"><h2>Unavailable times</h2><p class="muted">Blocking booking times will be available after your mentor profile is verified.</p><a class="btn ghost" href="#settings">Mentor settings</a></section>';
  var verificationNotice = "";
  if (!profile) {
    verificationNotice = '<section class="box verify-status"><b>Set up your mentor profile</b><p class="muted">After you create it, submit your school ID and fee receipt for review. Your profile will not appear in mentor search until it is approved.</p><a class="btn" href="#settings">Set up mentor profile</a></section>';
  } else if (!verification || verification.status === "rejected") {
    verificationNotice = '<section class="box verify-status"><b>Verification required</b><p class="muted">Your mentor profile is saved, but it is not visible to learners yet. Submit your school ID and fee receipt for review.</p><a class="btn" href="#settings">Verify my profile</a></section>';
  } else if (verification.status === "pending") {
    verificationNotice = '<section class="box verify-status"><b>Verification in review</b><p class="muted">Your profile will appear in mentor search after a reviewer approves your documents.</p><a class="btn ghost" href="#settings">View verification status</a></section>';
  }
  var visibilityLabel = !profile ? "Not set up" : !verification || verification.status !== "verified" ? "Unverified" : profile.is_available ? "Available" : "Paused";
  body.innerHTML = verificationNotice + '<div class="dash-stats"><div class="dash-stat"><b>' + pendingSessions.length + '</b><span>Bookings to review</span></div><div class="dash-stat"><b>' + upcomingSessions.length + '</b><span>Upcoming sessions</span></div><div class="dash-stat"><b>' + visibilityLabel + '</b><span>Profile visibility</span></div></div>' +
    unavailablePanel + '<section class="box request-box"><div class="dash-heading"><div><b>Booking requests</b><p class="muted">Accept or decline requests for a scheduled learning session.</p></div></div>' + bookingRows + '</section><section class="box request-box mentor-student-notes-dashboard"><div class="dash-heading"><div><h2>Student notes</h2><p class="muted">Private notes appear after a booked chat has started. Students and other mentors cannot see them.</p></div></div><div id="mentorStudentNotesList"><div class="local-loading">Loading your private notes…</div></div></section><section class="box request-box"><h2>Earnings ledger</h2><div id="mentorEarningsLedger"><div class="local-loading">Loading earnings…</div></div></section>';
  await loadMentorStudentNotesDashboard();
  await loadMeridianFinancialLedger(document.getElementById("mentorEarningsLedger"), false);
  if (verification && verification.status === "verified") await loadMentorScheduleControls();
}
document.getElementById("tutorDashboardBody").addEventListener("click", async function (e) {
  var notesButton = e.target.closest("[data-open-mentor-student-notes]");
  if (notesButton) { await openMentorStudentNotesDialog(notesButton.dataset.learnerId, notesButton.dataset.learnerName); return; }
  var sessionAction = e.target.closest("[data-session-action]");
  if (sessionAction) {
    var action = sessionAction.dataset.sessionAction, declineReason = null;
    if (action === "declined") { declineReason = askMeridianDeclineReason(); if (declineReason === null) return; if (!declineReason) { window.alert("Choose 1, 2, 3, or 4."); return; } }
    sessionAction.disabled = true;
    var result = await supabaseClient.functions.invoke("meridian-session-action", { body: { sessionId: sessionAction.dataset.sessionId, action: action, declineReason: declineReason } });
    if (result.error || result.data && result.data.error) window.alert(await functionResultErrorText(result));
    await drawTutorDashboard();
  }
});
document.getElementById("settings").addEventListener("change", async function (e) {
  if (!e.target.matches("[data-available]")) return;
  var result = await supabaseClient.from("tutor_profiles").update({ is_available: e.target.checked }).eq("user_id", user.id);
  if (result.error) window.alert(authErrorText(result.error));
  await loadTutorDirectory();
  await loadPeerSettingsPage();
});

function openTutorVerificationForm() {
  if (!canMentor(user)) return;
  dlg.classList.remove("auth-screen");
  dlg.classList.remove("profile-dialog");
  dbody.innerHTML = '<h3 id="dt">Submit mentor verification</h3><p class="muted">Learners from every class can apply to mentor younger learners. Upload a school ID card and fee receipt so a reviewer can verify your class and school. Files remain private.</p><div class="verify-doc-fields"><label>School ID card<input id="verifySchoolId" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><label>Fee receipt<input id="verifyFeeReceipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label></div><p class="note">Each file must be JPG, PNG, WebP, or PDF and no larger than 5 MB. Do not upload unrelated personal documents.</p><div class="err" id="verificationError" role="alert"></div><div class="row"><button class="btn ghost" id="cancelVerification">Cancel</button><button class="btn" id="submitVerification">Send for review</button></div>';
  if (!dlg.open) dlg.showModal();
  document.getElementById("cancelVerification").onclick = function () { dlg.close(); };
  document.getElementById("submitVerification").onclick = async function () {
    var schoolId = document.getElementById("verifySchoolId").files[0];
    var receipt = document.getElementById("verifyFeeReceipt").files[0];
    var errorEl = document.getElementById("verificationError");
    var button = document.getElementById("submitVerification");
    if (!schoolId || !receipt) { errorEl.textContent = "Choose both the school ID card and fee receipt."; return; }
    var allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if ([schoolId, receipt].some(function (file) { return file.size > 5 * 1024 * 1024 || allowed.indexOf(file.type) < 0; })) {
      errorEl.textContent = "Each file must be JPG, PNG, WebP, or PDF and no larger than 5 MB."; return;
    }
    if (!window.crypto || !window.crypto.randomUUID) { errorEl.textContent = "Update your browser before submitting verification."; return; }
    button.disabled = true; button.textContent = "Uploading privately…"; errorEl.textContent = "";
    var requestId = window.crypto.randomUUID(), uploaded = [];
    var request = await supabaseClient.from("tutor_verification_requests").insert({ id: requestId, user_id: user.id, status: "pending" }).select("id").single();
    if (request.error) { errorEl.textContent = authErrorText(request.error); button.disabled = false; button.textContent = "Send for review"; return; }
    var inputs = [{ file: schoolId, type: "school_id" }, { file: receipt, type: "fee_receipt" }];
    for (var i = 0; i < inputs.length; i++) {
      var safeName = inputs[i].file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "document";
      var path = user.id + "/" + requestId + "/" + inputs[i].type + "-" + safeName;
      var uploadedFile = await supabaseClient.storage.from("tutor-verification").upload(path, inputs[i].file, { contentType: inputs[i].file.type, upsert: false });
      if (uploadedFile.error) {
        if (uploaded.length) await supabaseClient.storage.from("tutor-verification").remove(uploaded.map(function (item) { return item.path; }));
        await supabaseClient.from("tutor_verification_requests").delete().eq("id", requestId).eq("user_id", user.id);
        errorEl.textContent = authErrorText(uploadedFile.error); button.disabled = false; button.textContent = "Send for review"; return;
      }
      uploaded.push({ path: path, type: inputs[i].type });
    }
    var metadata = await supabaseClient.from("tutor_verification_documents").insert(uploaded.map(function (item) { return { request_id: requestId, document_type: item.type, storage_path: item.path }; }));
    if (metadata.error) {
      await supabaseClient.from("tutor_verification_requests").delete().eq("id", requestId).eq("user_id", user.id);
      await supabaseClient.storage.from("tutor-verification").remove(uploaded.map(function (item) { return item.path; }));
      errorEl.textContent = authErrorText(metadata.error); button.disabled = false; button.textContent = "Send for review"; return;
    }
    dlg.close();
    if (curRoute === "settings") await loadPeerSettingsPage();
    else await drawTutorDashboard();
  };
}

async function drawVerificationAdmin() {
  var body = document.getElementById("verificationAdminBody");
  if (!body) return;
  if (!user || !isVerificationAdmin) { body.innerHTML = '<div class="box">This area is for trusted reviewers only.</div>'; return; }
  body.innerHTML = '<div class="box local-loading">Loading review queue…</div>';
  var result = await supabaseClient.from("tutor_verification_requests").select("id, user_id, submitted_at").eq("status", "pending").order("submitted_at", { ascending: true });
  if (result.error) body.innerHTML = '<section class="safety-review-section" id="safety-mentor-verification"><h2>Mentor applications</h2><div class="box err">' + esc(authErrorText(result.error)) + '</div></section>';
  else if (!result.data || !result.data.length) body.innerHTML = '<section class="safety-review-section" id="safety-mentor-verification"><h2>Mentor applications</h2><div class="box">No mentor verification requests waiting.</div></section>';
  else {
  var ids = result.data.map(function (r) { return r.user_id; }), reqIds = result.data.map(function (r) { return r.id; });
  var extra = await Promise.all([
    supabaseClient.from("profiles").select("id, display_name, grade").in("id", ids),
    supabaseClient.from("profile_locations").select("user_id, school, city, state, country").in("user_id", ids),
    supabaseClient.from("tutor_verification_documents").select("request_id, document_type, storage_path").in("request_id", reqIds),
    supabaseClient.from("tutor_profiles").select("user_id, headline, subjects").in("user_id", ids),
  ]);
  if (extra.some(function (item) { return item.error; })) body.innerHTML = '<section class="safety-review-section" id="safety-mentor-verification"><h2>Mentor applications</h2><div class="box err">' + esc(authErrorText(extra.filter(function (item) { return item.error; })[0].error)) + '</div></section>';
  else {
  var profiles = {}, locations = {}, docs = {}, tutorProfiles = {};
  (extra[0].data || []).forEach(function (p) { profiles[p.id] = p; });
  (extra[1].data || []).forEach(function (l) { locations[l.user_id] = l; });
  (extra[2].data || []).forEach(function (d) { (docs[d.request_id] = docs[d.request_id] || []).push(d); });
  (extra[3].data || []).forEach(function (tp) { tutorProfiles[tp.user_id] = tp; });
  var cards = [];
  for (var j = 0; j < result.data.length; j++) {
    var row = result.data[j], p = profiles[row.user_id] || {}, l = locations[row.user_id] || {}, items = docs[row.id] || [], links = [], allDocsAvailable = true;
    for (var k = 0; k < items.length; k++) {
      var signed = await supabaseClient.storage.from("tutor-verification").createSignedUrl(items[k].storage_path, 300);
      if (signed.error) allDocsAvailable = false;
      links.push('<div class="admin-doc"><span>' + (items[k].document_type === "school_id" ? "School ID card" : "Fee receipt") + '</span>' + (signed.error ? '<span class="muted">Preview unavailable</span>' : '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(signed.data.signedUrl) + '">Open private file</a>') + '</div>');
    }
    var tp = tutorProfiles[row.user_id] || {}, hasId = items.some(function (d) { return d.document_type === "school_id"; }), hasReceipt = items.some(function (d) { return d.document_type === "fee_receipt"; });
    cards.push('<article class="box"><h3>' + esc(p.display_name || "Learner") + ' · Class ' + esc(String(p.grade || "—")) + '</h3><p class="muted">' + esc([l.school,l.city,l.state,l.country].filter(Boolean).join(" · ") || "Location not set") + '<br>Guidance areas: ' + esc((tp.subjects || []).join(", ") || "Not set") + '<br>Guidance note: ' + esc(tp.headline || "Not set") + '<br>Submitted ' + esc(new Date(row.submitted_at).toLocaleString()) + '</p>' + (links.join("") || '<p class="err">No documents attached.</p>') + '<label>Reviewer note (optional)<input data-review-note="' + esc(row.id) + '" maxlength="500" placeholder="Private note; not shown on the mentor profile"></label><div class="row"><button class="btn" data-review="verified" data-review-id="' + esc(row.id) + '" data-user-id="' + esc(row.user_id) + '" ' + (!(hasId && hasReceipt && Number(p.grade) >= 9 && Number(p.grade) <= 12 && allDocsAvailable) ? 'disabled title="Both documents must be available and class must be 9–12"' : '') + '>Approve and verify</button><button class="btn ghost" data-review="rejected" data-review-id="' + esc(row.id) + '" data-user-id="' + esc(row.user_id) + '">Reject</button></div></article>');
  }
  body.innerHTML = '<section class="safety-review-section" id="safety-mentor-verification"><h2>Mentor applications</h2>' + cards.join("") + '</section>';
  }
  }
  await drawGuardianConsentQueue(body);
  await drawAchievementReviewQueue(body);
  await drawMeridianReportQueue(body);
}
async function drawMeridianFinancialQueue(body) {
  body.querySelectorAll(".meridian-financial-queue").forEach(function (section) { section.remove(); });
  var section = document.createElement("section"); section.className = "box meridian-financial-queue";
  section.innerHTML = '<h2>Session settlement ledger</h2><p class="muted">Review session price, Meridian fee, Mentor share, and payment/refund state. Settlements are manual; no transfer is sent from this page.</p><div data-ledger-content><div class="local-loading">Loading settlement ledger…</div></div>';
  body.appendChild(section);
  await loadMeridianFinancialLedger(section.querySelector("[data-ledger-content]"), true);
}
async function drawGuardianConsentQueue(body) {
  body.querySelectorAll(".guardian-consent-queue").forEach(function (section) { section.remove(); });
  var section = document.createElement("section"); section.className = "guardian-consent-queue safety-review-section"; section.id = "safety-guardians";
  section.innerHTML = '<h2>Guardian email confirmations</h2><p class="muted">Parents or guardians now approve or cancel through a one-time email link. Meridian records that choice automatically; reviewers cannot manually approve guardian consent here. School-document verification and the separate mentor clearance remain reviewer-controlled.</p>';
  body.appendChild(section);
}
async function drawMeridianReportQueue(body) {
  body.querySelectorAll(".meridian-report-queue").forEach(function (section) { section.remove(); });
  var result = await supabaseClient.from("reports").select("id,reporter_id,reported_user_id,post_id,doubt_id,reason,details,status,severity,is_auto_flagged,created_at").eq("status", "new").order("created_at", { ascending: true }).limit(100);
  var section = document.createElement("section"); section.className = "meridian-report-queue safety-review-section"; section.id = "safety-reports";
  section.innerHTML = '<h2>Community safety reports</h2><p class="muted">Review reports and apply a proportionate action. Suspensions expire after 24 hours by default.</p>';
  if (result.error) section.insertAdjacentHTML("beforeend", '<div class="box">Reports could not load: ' + esc(authErrorText(result.error)) + '</div>');
  else if (!result.data || !result.data.length) section.insertAdjacentHTML("beforeend", '<div class="box">No new reports.</div>');
  else {
    var ids = Array.from(new Set(result.data.map(function (row) { return row.reported_user_id; }).filter(Boolean))), names = {};
    if (ids.length) { var profiles = await supabaseClient.from("profiles").select("id,display_name").in("id", ids); (profiles.data || []).forEach(function (profile) { names[profile.id] = profile.display_name; }); }
    result.data.forEach(function (row) {
      var target = row.reported_user_id ? (names[row.reported_user_id] || "Meridian account") : "Content report";
      section.insertAdjacentHTML("beforeend", '<article class="box"><b>' + esc(row.reason.replace(/_/g," ")) + (row.is_auto_flagged ? ' · Safety filter' : '') + '</b><p>' + esc(target) + ' · ' + esc(new Date(row.created_at).toLocaleString()) + '</p>' + (row.details ? '<p class="muted">' + esc(row.details) + '</p>' : '') + '<div class="row"><button class="btn ghost" data-meridian-review="warn" data-report-id="' + esc(row.id) + '">Warn</button><button class="btn ghost" data-meridian-review="suspend" data-report-id="' + esc(row.id) + '">Suspend 24h</button><button class="btn ghost" data-meridian-review="ban" data-report-id="' + esc(row.id) + '">Ban</button><button class="btn" data-meridian-review="resolve" data-report-id="' + esc(row.id) + '">Resolve</button></div></article>');
    });
  }
  body.appendChild(section);
}
async function drawAchievementReviewQueue(body) {
  body.querySelectorAll(".achievement-review-queue").forEach(function (oldSection) { oldSection.remove(); });
  var result = await supabaseClient.from("mentor_achievements")
    .select("id,user_id,category,title,issuer,achievement_year,public_summary,evidence_path,public_evidence_path,created_at")
    .eq("status", "pending").order("created_at", { ascending: true });
  var section = document.createElement("section"); section.className = "achievement-review-queue safety-review-section"; section.id = "safety-achievements";
  if (result.error) { section.innerHTML = '<h2>Achievement review</h2><p class="muted">Run the latest Meridian database migration to enable this review queue.</p>'; body.appendChild(section); return; }
  section.innerHTML = '<h2>Achievement review</h2><p class="muted">Review the private evidence. Only approve an optional public file if it has no sensitive details.</p>';
  if (!result.data || !result.data.length) { section.insertAdjacentHTML("beforeend", '<div class="box">No achievement submissions waiting.</div>'); body.appendChild(section); return; }
  var ids = result.data.map(function (row) { return row.user_id; });
  var profileResult = await supabaseClient.from("profiles").select("id,display_name,grade").in("id", ids), profiles = {};
  (profileResult.data || []).forEach(function (profile) { profiles[profile.id] = profile; });
  for (var i = 0; i < result.data.length; i++) {
    var item = result.data[i], profile = profiles[item.user_id] || {}, privateLink = await supabaseClient.storage.from("mentor-achievements").createSignedUrl(item.evidence_path, 300), publicLink = item.public_evidence_path ? await supabaseClient.storage.from("mentor-achievements").createSignedUrl(item.public_evidence_path, 300) : null;
    var links = '<div class="admin-doc"><span>Private supporting proof</span>' + (privateLink.error ? '<span class="muted">Preview unavailable</span>' : '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(privateLink.data.signedUrl) + '">Review private proof</a>') + '</div>';
    if (item.public_evidence_path) links += '<div class="admin-doc"><span>Proposed public copy — check redaction</span>' + (!publicLink || publicLink.error ? '<span class="muted">Preview unavailable</span>' : '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(publicLink.data.signedUrl) + '">Review proposed copy</a>') + '</div>';
    section.insertAdjacentHTML("beforeend", '<article class="box achievement-review-card"><h3>' + esc(profile.display_name || "Mentor") + ' · Class ' + esc(String(profile.grade || "—")) + '</h3><p><b>' + esc(item.title) + '</b><br>' + esc([item.category, item.issuer, item.achievement_year].filter(Boolean).join(" · ")) + '</p><p class="muted">' + esc(item.public_summary) + '</p>' + links + '<div class="row"><button type="button" class="btn" data-achievement-review="approved" data-achievement-id="' + esc(item.id) + '">Approve for profile</button><button type="button" class="btn ghost" data-achievement-review="rejected" data-achievement-id="' + esc(item.id) + '">Decline</button></div></article>');
  }
  body.appendChild(section);
}
var safetyReviewJumps = document.querySelector(".safety-review-jumps");
if (safetyReviewJumps) safetyReviewJumps.addEventListener("click", function (event) {
  var jump = event.target.closest("[data-review-jump]");
  var target = jump && document.getElementById(jump.dataset.reviewJump);
  if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
});
document.getElementById("verificationAdminBody").addEventListener("click", async function (event) {
  var moderationButton = event.target.closest("[data-meridian-review]");
  if (moderationButton) {
    if (!isVerificationAdmin) return;
    var note = window.prompt("Optional private reviewer note:", "");
    if (note === null) return;
    moderationButton.disabled = true;
    var action = moderationButton.dataset.meridianReview;
    var moderation = await supabaseClient.rpc("meridian_review_report", { p_report_id: moderationButton.dataset.reportId, p_action: action, p_note: note, p_suspend_until: action === "suspend" ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null });
    if (moderation.error) { window.alert(authErrorText(moderation.error)); moderationButton.disabled = false; return; }
    await drawVerificationAdmin();
    return;
  }
  var achievementButton = event.target.closest("[data-achievement-review]");
  if (achievementButton) {
    if (!isVerificationAdmin) return;
    achievementButton.disabled = true;
    var achievementId = achievementButton.dataset.achievementId;
    var achievementRow = await supabaseClient.from("mentor_achievements").select("evidence_path,public_evidence_path").eq("id", achievementId).eq("status", "pending").maybeSingle();
    if (achievementRow.error || !achievementRow.data) { window.alert(achievementRow.error ? authErrorText(achievementRow.error) : "This submission has already been reviewed."); await drawVerificationAdmin(); return; }
    var achievementDecision = achievementButton.dataset.achievementReview;
    var achievementResult = await supabaseClient.from("mentor_achievements").update({ status: achievementDecision, reviewed_at: new Date().toISOString(), reviewed_by: user.id }).eq("id", achievementId).eq("status", "pending");
    if (achievementResult.error) { window.alert(authErrorText(achievementResult.error)); achievementButton.disabled = false; return; }
    var proofPaths = [achievementRow.data.evidence_path];
    if (achievementDecision === "rejected") proofPaths.push(achievementRow.data.public_evidence_path);
    proofPaths = proofPaths.filter(Boolean);
    var proofRemoval = proofPaths.length ? await supabaseClient.storage.from("mentor-achievements").remove(proofPaths) : { error: null };
    if (proofRemoval.error) window.alert("Decision saved, but a private file could not be deleted. Only you and trusted reviewers can still open it.");
    else {
      var clearedPaths = { evidence_path: null };
      if (achievementDecision === "rejected") clearedPaths.public_evidence_path = null;
      var clearResult = await supabaseClient.from("mentor_achievements").update(clearedPaths).eq("id", achievementId);
      if (clearResult.error) window.alert("Decision saved and files removed, but the file record could not be cleared: " + authErrorText(clearResult.error));
    }
    await drawVerificationAdmin();
    return;
  }
  var button = event.target.closest("[data-review]");
  if (!button || !isVerificationAdmin) return;
  button.disabled = true;
  var requestId = button.dataset.reviewId, decision = button.dataset.review, userId = button.dataset.userId;
  var noteInput = document.querySelector('[data-review-note="' + requestId + '"]');
  var feedback = null;
  if (decision === "rejected") {
    feedback = window.prompt("Reason shown to the mentor. Explain what they should fix.", "");
    if (feedback === null) { button.disabled = false; return; }
    feedback = feedback.trim().slice(0, 500);
    if (feedback.length < 5) { window.alert("Please enter a clear reason of at least 5 characters."); button.disabled = false; return; }
  }
  var review = await supabaseClient.from("tutor_verification_requests").update({ status: decision, reviewed_at: new Date().toISOString(), review_feedback: feedback }).eq("id", requestId).eq("status", "pending");
  if (review.error) { window.alert(authErrorText(review.error)); button.disabled = false; return; }
  var note = await supabaseClient.from("tutor_verification_reviews").upsert({ request_id: requestId, reviewer_id: user.id, note: noteInput ? noteInput.value.trim() || null : null });
  var docs = await supabaseClient.from("tutor_verification_documents").select("id, storage_path").eq("request_id", requestId);
  var cleanupError = null;
  if (!docs.error && docs.data && docs.data.length) {
    var removed = await supabaseClient.storage.from("tutor-verification").remove(docs.data.map(function (doc) { return doc.storage_path; }));
    if (removed.error) cleanupError = removed.error;
    else {
      var deletedMetadata = await supabaseClient.from("tutor_verification_documents").delete().eq("request_id", requestId);
      if (deletedMetadata.error) cleanupError = deletedMetadata.error;
    }
  } else if (docs.error) cleanupError = docs.error;
  if (note.error) window.alert("Decision saved, but the private reviewer note could not be saved: " + authErrorText(note.error));
  if (cleanupError) window.alert("Decision saved. Private files could not be removed automatically; please retry cleanup from Supabase Storage.");
  await drawVerificationAdmin();
  await loadTutorDirectory();
  if (userId === user.id && curRoute === "dashboard") await drawTutorDashboard();
});

var posts = [];
var fSub = "All",
  openR = {};
var fsel = document.getElementById("fSub"),
  fch = document.getElementById("fchips"),
  flist = document.getElementById("flist");
function who() {
  var me = tutors.filter(function (t) {
    return t.me;
  })[0];
  if (me) return { n: me.n, g: me.g };
  return { n: user ? user.n : "You", g: "Learner" };
}
function hasBlue(n) {
  return tutors.some(function (t) {
    return t.n === n && t.blue;
  });
}

function relationRow(value) {
  return Array.isArray(value) ? (value[0] || {}) : (value || {});
}

function relativeTime(value) {
  var seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h";
  if (seconds < 604800) return Math.floor(seconds / 86400) + "d";
  return new Date(value).toLocaleDateString();
}

function socialAvatar(profile, name) {
  return profile && profile.avatar_url
    ? '<img src="' + esc(profile.avatar_url) + '" alt="">'
    : esc(ini(name || "Meridian").slice(0, 2).toUpperCase());
}
function socialCommentHtml(comment, postId, myId) {
  var author = relationRow(comment.profiles), name = author.display_name || "Learner";
  return '<div class="social-comment"><div class="social-comment-byline"><b>' + esc(name) + '</b><span>' + esc(relativeTime(comment.created_at)) + '</span>' + (comment.author_id === myId ? '' : '<button type="button" class="act" data-social-report="' + esc(postId) + '" data-report-user="' + esc(comment.author_id) + '">Report</button>') + '</div><p>' + esc(comment.content) + '</p></div>';
}
function socialPostHtml(row, myId) {
  var profile = relationRow(row.profiles), name = profile.display_name || "Meridian member";
  var reactions = Array.isArray(row.post_reactions) ? row.post_reactions : [];
  var liked = reactions.some(function (reaction) { return reaction.user_id === myId; });
  var commentButton = '◯ <span data-comment-count-label>Comments</span>';
  var media = row.media_url ? (row.media_signed_url ? (row.media_type === "video"
    ? '<div class="social-post-media"><video controls preload="metadata" playsinline src="' + esc(row.media_signed_url) + '"></video></div>'
    : '<div class="social-post-media"><img loading="lazy" src="' + esc(row.media_signed_url) + '" alt="Photo shared by ' + esc(name) + '"></div>') : '<p class="muted">Media is temporarily unavailable. Refresh the feed to reload it.</p>') : "";
  return '<article class="social-post" data-social-post="' + esc(row.id) + '"><div class="social-post-head"><div class="social-avatar">' + socialAvatar(profile, name) + '</div><div><div class="social-post-author">' + esc(name) + (profile.grade ? ' · Class ' + esc(String(profile.grade)) : '') + '</div><div class="social-post-time">' + esc(relativeTime(row.created_at)) + '</div></div>' + (row.author_id === myId ? '<button class="act delete-action" data-social-delete="' + esc(row.id) + '" style="margin-left:auto">Delete</button>' : '<button class="act" data-social-report="' + esc(row.id) + '" data-report-user="' + esc(row.author_id) + '" style="margin-left:auto">Report</button>') + '</div><div class="social-post-copy">' + esc(row.content) + '</div>' + media + '<div class="social-post-actions"><button type="button" data-social-like="' + esc(row.id) + '" data-like-count="' + reactions.length + '" aria-pressed="' + liked + '">♥ <span data-like-count-label>' + reactions.length + ' ' + (reactions.length === 1 ? 'Like' : 'Likes') + '</span></button><button type="button" data-social-comments="' + esc(row.id) + '" aria-expanded="false" aria-controls="comments-panel-' + esc(row.id) + '">' + commentButton + '</button></div><section class="social-comments" id="comments-panel-' + esc(row.id) + '" data-social-comments-panel="' + esc(row.id) + '" data-comment-offset="0" data-comment-count="" data-comments-loaded="false" hidden><button type="button" class="social-comments-more" data-social-comments-more="' + esc(row.id) + '" hidden>Load earlier comments</button><div class="social-comments-list" data-social-comments-list></div><div class="social-comments-status" data-social-comments-status role="status" aria-live="polite"></div><form class="social-comment-form" data-social-comment-form="' + esc(row.id) + '"><input id="comment-input-' + esc(row.id) + '" maxlength="2000" placeholder="Write a comment…" aria-label="Write a comment"><button class="btn ghost" type="submit">Comment</button></form></section></article>';
}
async function loadSocialPostComments(panel, older) {
  if (!panel || !supabaseClient) return;
  var postId = panel.dataset.socialCommentsPanel, status = panel.querySelector("[data-social-comments-status]"), list = panel.querySelector("[data-social-comments-list]"), more = panel.querySelector("[data-social-comments-more]"), pageSize = 10;
  var offset = Number(panel.dataset.commentOffset || 0);
  if (status) status.textContent = "Loading comments…";
  if (more) more.disabled = true;
  var countRequest = older ? Promise.resolve(null) : supabaseClient.from("post_comments").select("id", { count: "exact", head: true }).eq("post_id", postId);
  var commentsRequest = supabaseClient.from("post_comments").select("id, post_id, author_id, content, created_at, profiles!post_comments_author_id_fkey(display_name)").eq("post_id", postId).order("created_at", { ascending: false }).range(offset, offset + pageSize - 1);
  var responses = await Promise.all([countRequest, commentsRequest]), countResult = responses[0], result = responses[1];
  if (result.error) { if (status) status.textContent = "Could not load comments: " + authErrorText(result.error); if (more) more.disabled = false; return; }
  var rows = result.data || [], displayRows = rows.slice().reverse();
  if (older) list.insertAdjacentHTML("afterbegin", displayRows.map(function (row) { return socialCommentHtml(row, postId, user.id); }).join(""));
  else list.innerHTML = displayRows.length ? displayRows.map(function (row) { return socialCommentHtml(row, postId, user.id); }).join("") : '<p class="social-comments-empty">No comments yet. Start the conversation.</p>';
  offset += rows.length;
  panel.dataset.commentOffset = String(offset);
  panel.dataset.commentsLoaded = "true";
  if (!older && countResult && !countResult.error) panel.dataset.commentCount = String(countResult.count || 0);
  var count = panel.dataset.commentCount === "" ? NaN : Number(panel.dataset.commentCount);
  var countLabel = panel.closest("[data-social-post]").querySelector("[data-comment-count-label]");
  if (countLabel && Number.isFinite(count)) countLabel.textContent = count + (count === 1 ? " Comment" : " Comments");
  if (more) { more.hidden = !rows.length || rows.length < pageSize || (Number.isFinite(count) && offset >= count); more.disabled = false; }
  if (status) status.textContent = countResult && countResult.error && !older ? "Comments loaded; the total count is unavailable." : "";
}
function learnerInterestTerms() {
  var guidance = user && user.guidance || {};
  return Array.from(new Set([].concat(guidance.help_subjects || [], guidance.target_exam || [], guidance.goal_decision || [], guidance.board || [])
    .map(function (value) { return String(value || "").trim().replaceAll("_", " ").toLowerCase(); })
    .filter(function (value) { return value.length > 1; })));
}
function interestMatches(text, terms) {
  var content = String(text || "").toLowerCase();
  return terms.reduce(function (count, term) { return content.indexOf(term) >= 0 ? count + 1 : count; }, 0);
}
function ageInHours(createdAt) {
  var time = new Date(createdAt).getTime();
  return Number.isFinite(time) ? Math.max(0, (Date.now() - time) / 3600000) : 168;
}
function rankWithVariety(items, scoreFor) {
  var remaining = items.slice(), ranked = [], authorCounts = {};
  while (remaining.length) {
    var bestIndex = 0, bestScore = -Infinity;
    remaining.forEach(function (item, index) {
      var authorId = String(item.author_id || item.authorId || ""), score = scoreFor(item);
      if (ranked.length && authorId && authorId === String(ranked[ranked.length - 1].author_id || ranked[ranked.length - 1].authorId || "")) score -= 2.5;
      score -= Math.min(authorCounts[authorId] || 0, 2) * 0.45;
      if (score > bestScore || (score === bestScore && ageInHours(item.created_at) < ageInHours(remaining[bestIndex].created_at))) { bestIndex = index; bestScore = score; }
    });
    var next = remaining.splice(bestIndex, 1)[0], key = String(next.author_id || next.authorId || "");
    authorCounts[key] = (authorCounts[key] || 0) + 1;
    ranked.push(next);
  }
  return ranked;
}
async function followedAuthorIds(userId) {
  var result = await supabaseClient.from("follows").select("following_id").eq("follower_id", userId);
  return new Set(result.error ? [] : (result.data || []).map(function (row) { return row.following_id; }));
}
function rankSocialPosts(rows, followedIds, terms, myId) {
  var likedAuthors = new Set();
  rows.forEach(function (row) {
    if ((row.post_reactions || []).some(function (reaction) { return reaction.user_id === myId; })) likedAuthors.add(row.author_id);
  });
  return rankWithVariety(rows, function (row) {
    var reactions = row.post_reactions || [],
      likes = reactions.filter(function (reaction) { return reaction.reaction === "like"; }).length,
      age = ageInHours(row.created_at), matches = interestMatches(row.content, terms);
    return (followedIds.has(row.author_id) ? 5 : 0)
      + (likedAuthors.has(row.author_id) && !followedIds.has(row.author_id) ? 2 : 0)
      + Math.min(matches, 2) * 2.5
      + Math.log1p(likes) * 0.9
      + 3 / (1 + age / 48)
      + (row.author_id === myId ? 0.25 : 0);
  });
}
async function loadSocialFeed() {
  var list = document.getElementById("socialPostList");
  if (!list) return;
  if (!user || !supabaseClient) { list.innerHTML = '<div class="community-empty">Sign in to view and share posts.</div>'; return; }
  var loadingUserId = user.id;
  list.innerHTML = '<div class="local-loading">Loading your learning feed…</div>';
  var results = await Promise.all([
    supabaseClient.from("posts").select("id, author_id, content, post_type, media_url, media_type, created_at, profiles!posts_author_id_fkey(display_name, grade, avatar_url), post_reactions(user_id, reaction)").order("created_at", { ascending: false }).limit(50),
    followedAuthorIds(loadingUserId),
  ]);
  var result = results[0], followedIds = results[1];
  if (!user || user.id !== loadingUserId || curRoute !== "feed") return;
  if (result.error) { list.innerHTML = '<div class="community-empty">Could not load posts: ' + esc(authErrorText(result.error)) + '. Check the Meridian database setup guide.</div>'; return; }
  var rows = rankSocialPosts(result.data || [], followedIds, learnerInterestTerms(), loadingUserId);
  await Promise.all(rows.map(async function(row){
    if(!row.media_url || /^https:\/\//i.test(row.media_url)) { row.media_signed_url = row.media_url || ""; return; }
    var signed = await supabaseClient.storage.from("post-media").createSignedUrl(row.media_url, 7200);
    row.media_signed_url = signed.error ? "" : signed.data.signedUrl;
  }));
  if (!user || user.id !== loadingUserId || curRoute !== "feed") return;
  list.innerHTML = rows.length ? rows.map(function (row) { return socialPostHtml(row, loadingUserId); }).join("") : '<div class="community-empty">No posts yet. Share a study tip or question to start the feed.</div>';
  var avatar = document.getElementById("socialComposerAvatar");
  if (avatar) avatar.innerHTML = socialAvatar({ avatar_url: user.avatarUrl }, user.n);
}
var socialMediaFile = null, socialPreviewUrl = "";
document.getElementById("socialPostMedia").addEventListener("change", function (event) {
  socialMediaFile = event.target.files[0] || null;
  var preview = document.getElementById("socialPostPreview"), label = document.getElementById("socialMediaName");
  if (socialPreviewUrl) URL.revokeObjectURL(socialPreviewUrl);
  preview.hidden = !socialMediaFile;
  if (!socialMediaFile) { label.textContent = "Up to 50 MB"; preview.innerHTML = ""; return; }
  socialPreviewUrl = URL.createObjectURL(socialMediaFile);
  label.textContent = socialMediaFile.name;
  preview.innerHTML = socialMediaFile.type.indexOf("video/") === 0 ? '<video controls playsinline src="' + socialPreviewUrl + '"></video>' : '<img alt="Selected photo preview" src="' + socialPreviewUrl + '">';
});
document.getElementById("publishSocialPost").addEventListener("click", async function () {
  var button = this, content = document.getElementById("socialPostText").value.trim(), message = document.getElementById("socialPostMessage");
  if (!user) { openSign(); return; }
  if (!content) { message.textContent = "Add a message before posting."; return; }
  if (content.length > 5000) { message.textContent = "Posts can be up to 5,000 characters."; return; }
  if (meridianContactWarning(content)) { message.textContent = "Meridian keeps personal contact details private. Remove phone numbers, emails, links, and social handles before posting."; return; }
  var type = socialMediaFile && socialMediaFile.type.indexOf("video/") === 0 ? "video" : socialMediaFile ? "image" : null;
  var allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime"];
  if (socialMediaFile && (allowed.indexOf(socialMediaFile.type) < 0 || socialMediaFile.size > 50 * 1024 * 1024)) { message.textContent = "Choose JPG, PNG, WebP, GIF, MP4, WebM, or MOV media under 50 MB."; return; }
  button.disabled = true; button.textContent = "Posting…"; message.textContent = "";
  var mediaUrl = null, mediaPath = null;
  if (socialMediaFile) {
    var uploadMediaFile = socialMediaFile;
    if (type === "image") { message.textContent = "Optimizing photo…"; uploadMediaFile = await optimizeMeridianImage(socialMediaFile, 1800); }
    var ext = uploadMediaFile.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    mediaPath = user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2) + "." + ext;
    var upload = await supabaseClient.storage.from("post-media").upload(mediaPath, uploadMediaFile, { contentType: uploadMediaFile.type, upsert: false });
    if (upload.error) { message.textContent = authErrorText(upload.error) + " — run the post-media SQL setup."; button.disabled = false; button.textContent = "Post"; return; }
    mediaUrl = mediaPath;
  }
  var created = await supabaseClient.from("posts").insert({ author_id: user.id, content: content, post_type: "general", media_url: mediaUrl, media_type: type }).select("id").single();
  if (created.error) { if (mediaPath) await supabaseClient.storage.from("post-media").remove([mediaPath]); message.textContent = authErrorText(created.error); }
  else {
    document.getElementById("socialPostText").value = ""; document.getElementById("socialPostMedia").value = ""; socialMediaFile = null; message.textContent = "Posted to your learning feed."; document.getElementById("socialPostPreview").hidden = true; document.getElementById("socialPostPreview").innerHTML = ""; document.getElementById("socialMediaName").textContent = "Up to 50 MB"; document.getElementById("socialComposeDialog").close();
    var newPost = { id: created.data.id, author_id: user.id, content: content, post_type: "general", media_url: mediaUrl, media_type: type, created_at: new Date().toISOString(), profiles: { display_name: user.n, grade: user.grade, avatar_url: user.avatarUrl }, post_reactions: [], post_comments: [] };
    if (mediaPath) { var signedMedia = await supabaseClient.storage.from("post-media").createSignedUrl(mediaPath, 7200); newPost.media_signed_url = signedMedia.error ? "" : signedMedia.data.signedUrl; }
    var postList = document.getElementById("socialPostList"), empty = postList.querySelector(".community-empty"); if (empty) empty.remove(); postList.insertAdjacentHTML("afterbegin", socialPostHtml(newPost, user.id));
  }
  button.disabled = false; button.textContent = "Post";
});
document.getElementById("openSocialCompose").addEventListener("click", function () {
  if (!user) { openSign(); return; }
  document.getElementById("socialComposeDialog").showModal();
  document.getElementById("socialPostText").focus();
});
document.getElementById("closeSocialCompose").addEventListener("click", function () { document.getElementById("socialComposeDialog").close(); });
document.getElementById("socialComposeDialog").addEventListener("click", function (event) { if (event.target === this) this.close(); });
document.getElementById("refreshSocialFeed").addEventListener("click", loadSocialFeed);
document.getElementById("socialPostList").addEventListener("click", async function (event) {
  var like = event.target.closest("[data-social-like]"), del = event.target.closest("[data-social-delete]"), commentsToggle = event.target.closest("[data-social-comments]"), moreComments = event.target.closest("[data-social-comments-more]"), report = event.target.closest("[data-social-report]");
  if (report) { await submitMeridianReport({ postId: report.dataset.socialReport, userId: report.dataset.reportUser }); return; }
  if (moreComments) { await loadSocialPostComments(moreComments.closest("[data-social-comments-panel]"), true); return; }
  if (commentsToggle) {
    var panel = document.getElementById(commentsToggle.getAttribute("aria-controls")), expanded = commentsToggle.getAttribute("aria-expanded") === "true";
    commentsToggle.setAttribute("aria-expanded", String(!expanded)); panel.hidden = expanded;
    if (!expanded && panel.dataset.commentsLoaded !== "true") await loadSocialPostComments(panel, false);
    return;
  }
  if (!user) { openSign(); return; }
  if (like) {
    var existing = like.getAttribute("aria-pressed") === "true", previousCount = Number(like.dataset.likeCount || 0), nextCount = Math.max(0, previousCount + (existing ? -1 : 1));
    like.disabled = true; like.setAttribute("aria-pressed", String(!existing)); like.dataset.likeCount = String(nextCount); like.querySelector("[data-like-count-label]").textContent = nextCount + (nextCount === 1 ? " Like" : " Likes");
    var result = existing ? await supabaseClient.from("post_reactions").delete().eq("post_id", like.dataset.socialLike).eq("user_id", user.id) : await supabaseClient.from("post_reactions").insert({ post_id: like.dataset.socialLike, user_id: user.id, reaction: "like" });
    if (result.error) { like.setAttribute("aria-pressed", String(existing)); like.dataset.likeCount = String(previousCount); like.querySelector("[data-like-count-label]").textContent = previousCount + (previousCount === 1 ? " Like" : " Likes"); window.alert(authErrorText(result.error)); }
    like.disabled = false;
  }
  else if (del) { if (!window.confirm("Delete this post?")) return; var postRow=await supabaseClient.from("posts").select("media_url").eq("id",del.dataset.socialDelete).eq("author_id",user.id).maybeSingle(); var removed = await supabaseClient.from("posts").delete().eq("id", del.dataset.socialDelete).eq("author_id", user.id); if (removed.error) window.alert(authErrorText(removed.error)); else { if(postRow.data&&postRow.data.media_url&&!/^https:\/\//i.test(postRow.data.media_url)) await supabaseClient.storage.from("post-media").remove([postRow.data.media_url]); del.closest("[data-social-post]").remove(); } }
});
document.getElementById("socialPostList").addEventListener("submit", async function (event) {
  var form = event.target.closest("[data-social-comment-form]"); if (!form) return; event.preventDefault();
  if (!user) { openSign(); return; }
  var input = form.querySelector("input"), value = input.value.trim(); if (!value) return;
  if (meridianContactWarning(value)) { window.alert("For safety, remove phone numbers, emails, links, and social handles from comments."); return; }
  var button = form.querySelector("button"), postId = form.dataset.socialCommentForm, post = form.closest("[data-social-post]"), panel = post.querySelector("[data-social-comments-panel]"), list = panel.querySelector("[data-social-comments-list]"), status = panel.querySelector("[data-social-comments-status]");
  button.disabled = true; button.textContent = "Posting…";
  var result = await supabaseClient.from("post_comments").insert({ post_id: postId, author_id: user.id, content: value });
  if (result.error) { window.alert(authErrorText(result.error)); }
  else {
    var comment = { id: "local-" + Date.now(), post_id: postId, author_id: user.id, content: value, created_at: new Date().toISOString(), profiles: { display_name: user.n } };
    var empty = list.querySelector(".social-comments-empty"); if (empty) empty.remove(); list.insertAdjacentHTML("beforeend", socialCommentHtml(comment, postId, user.id)); input.value = "";
    var count = panel.dataset.commentCount === "" ? NaN : Number(panel.dataset.commentCount);
    if (Number.isFinite(count)) { count++; panel.dataset.commentCount = String(count); post.querySelector("[data-comment-count-label]").textContent = count + (count === 1 ? " Comment" : " Comments"); }
    panel.dataset.commentOffset = String(Number(panel.dataset.commentOffset || 0) + 1);
    if (status) status.textContent = "";
  }
  button.disabled = false; button.textContent = "Comment";
});

async function loadDoubtsFromSupabase() {
  if (!supabaseClient || !user) {
    posts = [];
    doubtVotingReady = false;
    doubtFollowedIds = new Set();
    drawFeed();
    return;
  }
  var loadingUserId = user.id;
  doubtVotingReady = false;
  var voteNotice = document.getElementById("doubtVoteNotice");
  if (voteNotice) voteNotice.textContent = "";
  flist.innerHTML = '<div class="local-loading">Loading saved doubts…</div>';
  var result = await supabaseClient
    .from("doubts")
    .select("id, author_id, title, body, subject, grade, created_at, profiles!doubts_author_id_fkey(display_name, grade), answers(id, author_id, content, is_accepted, created_at, profiles!answers_author_id_fkey(display_name, grade))")
    .order("created_at", { ascending: false }).limit(100);
  if (!user || user.id !== loadingUserId) return;
  if (result.error) {
    posts = [];
    drawFeed();
    flist.innerHTML = '<div class="empty">Could not load saved doubts: ' + esc(authErrorText(result.error)) + '</div>';
    return;
  }
  var rows = result.data || [], voteResult = await supabaseClient.rpc("meridian_doubt_vote_summary", { p_doubt_ids: rows.map(function (row) { return row.id; }) });
  doubtFollowedIds = await followedAuthorIds(loadingUserId);
  if (!user || user.id !== loadingUserId) return;
  doubtVotingReady = !voteResult.error;
  var voteMap = new Map((voteResult.data || []).map(function (vote) { return [String(vote.doubt_id), vote]; }));
  voteNotice = document.getElementById("doubtVoteNotice");
  if (voteNotice) voteNotice.textContent = voteResult.error ? "Upvotes are temporarily unavailable until doubt voting is enabled." : "";
  posts = rows.map(function (row) {
    var author = relationRow(row.profiles);
    var authorGrade = author.grade || row.grade;
    var answers = Array.isArray(row.answers) ? row.answers.slice() : [];
    var vote = voteMap.get(String(row.id)) || {};
    answers.sort(function (a, b) {
      if (a.is_accepted !== b.is_accepted) return a.is_accepted ? -1 : 1;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
    return {
      id: row.id,
      authorId: row.author_id,
      n: author.display_name || "Meridian member",
      g: authorGrade ? "Class " + authorGrade : "Learner",
      sub: row.subject || "General",
      t: row.body || row.title,
      created_at: row.created_at,
      ago: relativeTime(row.created_at),
      likes: Number(vote.vote_count) || 0,
      liked: !!vote.has_voted,
      rep: answers.map(function (answer) {
        var answerAuthor = relationRow(answer.profiles);
        return {
          id: answer.id,
          authorId: answer.author_id,
          n: answerAuthor.display_name || "Meridian member",
          t: answer.content,
          isAccepted: answer.is_accepted,
        };
      }),
    };
  });
  drawFeed();
}
var doubtVotingReady = false, doubtFollowedIds = new Set();
fch.addEventListener("click", function (e) {
  var b = e.target.closest("[data-fs]");
  if (!b) return;
  fSub = b.dataset.fs;
  drawFeed();
});
flist.addEventListener("click", async function (e) {
  var b = e.target.closest("[data-act]");
  if (!b) return;
  var id = b.dataset.id,
    p = posts.filter(function (x) {
      return String(x.id) === String(id);
    })[0],
    a = b.dataset.act;
  if (!p) return;
  if (a === "report-doubt") {
    await submitMeridianReport({ doubtId: p.id, userId: p.authorId });
  } else if (a === "report-answer") {
    await submitMeridianReport({ doubtId: p.id, userId: b.dataset.authorId });
  } else if (a === "like") {
    if (!user) { openSign(); return; }
    if (!doubtVotingReady) { var notice = document.getElementById("doubtVoteNotice"); if (notice) notice.textContent = "Upvotes are temporarily unavailable until doubt voting is enabled."; return; }
    b.disabled = true;
    var wasLiked = p.liked;
    var voteChange = wasLiked
      ? await supabaseClient.from("doubt_votes").delete().eq("doubt_id", p.id).eq("user_id", user.id)
      : await supabaseClient.from("doubt_votes").insert({ doubt_id: p.id, user_id: user.id });
    if (voteChange.error) { var voteError = document.getElementById("doubtVoteNotice"); if (voteError) voteError.textContent = authErrorText(voteChange.error); b.disabled = false; return; }
    p.liked = !wasLiked;
    p.likes += p.liked ? 1 : -1;
    drawFeed();
  } else if (a === "reply") {
    if (!user) {
      openSign();
      return;
    }
    openR[id] = !openR[id];
    drawFeed();
    if (openR[id]) {
      var i = document.getElementById("ri" + id);
      if (i) i.focus();
    }
  } else if (a === "delete-doubt") {
    if (!user || p.authorId !== user.id) return;
    if (!window.confirm("Delete this doubt and all of its answers? This cannot be undone.")) return;
    b.disabled = true;
    b.textContent = "Deleting…";
    var deletedDoubt = await supabaseClient.from("doubts").delete().eq("id", p.id).eq("author_id", user.id);
    if (deletedDoubt.error) {
      document.getElementById("ferr").textContent = authErrorText(deletedDoubt.error);
      b.disabled = false;
      b.textContent = "Delete doubt";
      return;
    }
    posts = posts.filter(function (post) { return String(post.id) !== String(p.id); });
    delete openR[id];
    document.getElementById("ferr").textContent = "Doubt deleted.";
    drawFeed();
    if (curRoute === "me") drawMe();
  } else if (a === "delete-answer") {
    var ownedAnswer = p.rep.filter(function (answer) { return String(answer.id) === String(b.dataset.aid); })[0];
    if (!user || !ownedAnswer || ownedAnswer.authorId !== user.id) return;
    if (!window.confirm("Delete your answer? This cannot be undone.")) return;
    b.disabled = true;
    b.textContent = "Deleting…";
    var deletedAnswer = await supabaseClient.from("answers").delete()
      .eq("id", ownedAnswer.id)
      .eq("author_id", user.id);
    if (deletedAnswer.error) {
      document.getElementById("ferr").textContent = authErrorText(deletedAnswer.error);
      b.disabled = false;
      b.textContent = "Delete answer";
      return;
    }
    p.rep = p.rep.filter(function (answer) { return String(answer.id) !== String(ownedAnswer.id); });
    document.getElementById("ferr").textContent = "Answer deleted.";
    drawFeed();
  } else if (a === "send") {
    var inp = document.getElementById("ri" + id),
      v = inp.value.trim();
    if (!v) {
      inp.focus();
      return;
    }
    if (meridianContactWarning(v)) { document.getElementById("ferr").textContent = "For safety, remove phone numbers, emails, links, and social handles from your answer."; inp.focus(); return; }
    if (!user) {
      openSign();
      return;
    }
    b.disabled = true;
    var answer = await supabaseClient.from("answers").insert({
      doubt_id: p.id,
      author_id: user.id,
      content: v,
    }).select("id, author_id, content, is_accepted, created_at").single();
    if (answer.error) {
      document.getElementById("ferr").textContent = authErrorText(answer.error);
      b.disabled = false;
      return;
    }
    p.rep.push({ id: answer.data.id, authorId: user.id, n: user.n, t: answer.data.content, isAccepted: answer.data.is_accepted });
    drawFeed();
  }
});
var ft = document.getElementById("fText"),
  fc = document.getElementById("fCount");
document.getElementById("openDoubtCompose").addEventListener("click", function () {
  if (!user) { openSign(); return; }
  document.getElementById("doubtComposeDialog").showModal();
  ft.focus();
});
document.getElementById("closeDoubtCompose").addEventListener("click", function () { document.getElementById("doubtComposeDialog").close(); });
document.getElementById("doubtComposeDialog").addEventListener("click", function (event) { if (event.target === this) this.close(); });
ft.addEventListener("input", function () {
  fc.textContent = 200 - ft.value.length;
});
document.getElementById("fPost").addEventListener("click", async function () {
  var v = ft.value.trim(),
    subject = fsel.value.trim().replace(/\s+/g, " "),
    er = document.getElementById("ferr");
  if (!user) {
    er.textContent = "Sign in to post a doubt and see saved questions.";
    openSign();
    return;
  }
  if (!v) {
    er.textContent = "Write your doubt first.";
    return;
  }
  if (!subject) {
    er.textContent = "Add a subject so others can find your doubt.";
    fsel.focus();
    return;
  }
  if (meridianContactWarning(v)) { er.textContent = "For safety, remove phone numbers, emails, links, and social handles from your doubt."; return; }
  er.textContent = "";
  var button = this;
  button.disabled = true;
  button.textContent = "Saving…";
  var created = await supabaseClient.from("doubts").insert({
    author_id: user.id,
    title: v.length > 120 ? v.slice(0, 117) + "…" : v,
    body: v,
    subject: subject,
    grade: user.grade ? Number(user.grade) : null,
  }).select("id, author_id, title, body, subject, grade, created_at").single();
  button.disabled = false;
  button.textContent = "Post doubt";
  if (created.error) {
    er.textContent = authErrorText(created.error);
    return;
  }
  posts.unshift({
    id: created.data.id,
    authorId: user.id,
    n: user.n,
    g: user.grade ? "Class " + user.grade : "Learner",
    sub: created.data.subject || "General",
    t: created.data.body,
    created_at: created.data.created_at,
    ago: "just now",
    likes: 0,
    liked: false,
    rep: [],
  });
  ft.value = "";
  fsel.value = "";
  fc.textContent = 200;
  fSub = "All";
  document.getElementById("doubtComposeDialog").close();
  drawFeed();
});
var curRoute = "home";
var meridianPendingSharedTransition = null;
var meridianRouteTransition = { ready: false, active: false, bypass: false, queued: false };
function playMeridianRouteTransition() {
  var curtain = document.getElementById("meridianRouteWipe");
  if (!curtain || typeof curtain.animate !== "function") return false;
  meridianRouteTransition.active = true;
  curtain.hidden = false;
  curtain.style.clipPath = "inset(0 100% 0 0)";
  var shared = meridianPendingSharedTransition;
  meridianPendingSharedTransition = null;
  var ghost = null;
  var fromRect = null;
  if (shared && shared.source && shared.source.isConnected) {
    fromRect = shared.source.getBoundingClientRect();
    if (!fromRect.width || !fromRect.height) { shared = null; fromRect = null; }
  }
  if (shared && fromRect) {
    ghost = shared.source.cloneNode(true);
    ghost.removeAttribute("id");
    ghost.removeAttribute("data-transition-shared");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.position = "fixed";
    ghost.style.left = fromRect.left + "px";
    ghost.style.top = fromRect.top + "px";
    ghost.style.width = fromRect.width + "px";
    ghost.style.height = fromRect.height + "px";
    ghost.style.margin = "0";
    ghost.style.zIndex = "10001";
    ghost.style.pointerEvents = "none";
    ghost.style.overflow = "hidden";
    document.body.appendChild(ghost);
  }
  requestAnimationFrame(function () {
    var cover = curtain.animate(
      [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }],
      { duration: 330, easing: "cubic-bezier(.76,0,.24,1)" }
    );
    cover.finished.then(function () {
      meridianRouteTransition.bypass = true;
      meridianRouteTransition.queued = false;
      try { route(); } finally { meridianRouteTransition.bypass = false; }
      var morph = Promise.resolve();
      if (ghost) {
        var target = document.querySelector('[data-v="profile"] [data-transition-shared="' + shared.key + '"]');
        if (target) {
          var toRect = target.getBoundingClientRect();
          morph = ghost.animate([
            { left: fromRect.left + "px", top: fromRect.top + "px", width: fromRect.width + "px", height: fromRect.height + "px" },
            { left: toRect.left + "px", top: toRect.top + "px", width: toRect.width + "px", height: toRect.height + "px" }
          ], { duration: 570, easing: "cubic-bezier(.2,.75,.25,1)", fill: "forwards" }).finished.catch(function () {});
        }
      }
      var reveal = curtain.animate(
        [{ clipPath: "inset(0)" }, { clipPath: "inset(0 0 0 100%)" }],
        { duration: 380, easing: "cubic-bezier(.76,0,.24,1)" }
      );
      return Promise.all([reveal.finished.catch(function () {}), morph]);
    }).catch(function () {
      meridianRouteTransition.bypass = true;
      try { route(); } finally { meridianRouteTransition.bypass = false; }
    }).finally(function () {
      if (ghost && ghost.isConnected) ghost.remove();
      curtain.hidden = true;
      curtain.style.clipPath = "inset(0 100% 0 0)";
      meridianRouteTransition.active = false;
      if (meridianRouteTransition.queued) route();
    });
  });
  return true;
}
function postHtml(p) {
  var open = openR[p.id],
    n = p.rep.length;
  return (
    '<article class="post"><div class="votecol"><button class="vbtn" data-act="like" data-id="' +
    p.id +
    '" aria-pressed="' +
    !!p.liked +
    '" aria-label="Upvote" ' + (!doubtVotingReady ? 'disabled title="Upvotes are temporarily unavailable"' : '') + '>&#9650;</button><span class="vn">' +
    p.likes +
    '</span></div><div class="pm">' +
    '<div class="sub2"><span class="tag">#' +
    esc(p.sub).replace(/ /g, "") +
    "</span> Asked by <b>" +
    esc(p.n) +
    "</b>" +
    (hasBlue(p.n) ? BT : "") +
    ", " +
    esc(p.g) +
    ", " +
    p.ago +
    (p.ago === "now" ? "" : " ago") +
    "</div>" +
    '<section class="doubt-story-question"><span class="doubt-story-label">THE QUESTION</span><div class="pt ptitle">' +
    esc(p.t) +
    "</div></section>" +
    (n ? '<section class="doubt-story-answers"><span class="doubt-story-label">ANSWERS FROM THE COMMUNITY</span>' : '<section class="doubt-story-answers">') +
    p.rep
      .map(function (r, i) {
        return (
          '<div class="rep">' +
          (i === 0 ? '<div class="best">Top answer</div>' : "") +
          '<div class="rep-meta"><b>' +
          esc(r.n) +
          "</b>" +
          (hasBlue(r.n) ? BT : "") +
          (user && r.authorId === user.id
            ? '<button class="act delete-action" data-act="delete-answer" data-id="' + p.id + '" data-aid="' + esc(String(r.id)) + '">Delete answer</button>'
            : '<button class="act" data-act="report-answer" data-id="' + p.id + '" data-author-id="' + esc(r.authorId || "") + '">Report answer</button>') +
          '</div>' +
          "<div>" +
          esc(r.t) +
          "</div></div>"
        );
      })
      .join("") +
    "</section>" +
    '<div class="pa"><button class="act" data-act="reply" data-id="' +
    p.id +
    '" aria-expanded="' +
    !!open +
    '">' +
    (n ? "Add an answer (" + n + ")" : "Be the first to answer") +
    "</button>" +
    (user && p.authorId === user.id
      ? '<button class="act delete-action" data-act="delete-doubt" data-id="' + p.id + '">Delete doubt</button>'
      : '<button class="act" data-act="report-doubt" data-id="' + p.id + '">Report doubt</button>') +
    "</div>" +
    (open
      ? '<div class="rrow"><input id="ri' +
        p.id +
        '" maxlength="200" placeholder="Write your answer" aria-label="Write your answer"><button class="btn" data-act="send" data-id="' +
        p.id +
        '">Answer</button></div>'
      : "") +
    "</div></article>"
  );
}
function drawFeed() {
  var counts = {};
  posts.forEach(function (p) {
    counts[p.sub] = (counts[p.sub] || 0) + 1;
  });
  fch.innerHTML = Object.keys(counts)
    .map(function (s) {
      return (
        '<button class="chip" aria-pressed="' +
        (s === fSub) +
        '" data-fs="' +
        esc(s) +
        '">' +
        "#" + esc(s) + " (" + counts[s] + ")" +
        "</button>"
      );
    })
    .join("");
  var list = posts.filter(function (p) {
    return fSub === "All" || p.sub === fSub;
  });
  var interestTerms = learnerInterestTerms();
  list = rankWithVariety(list, function (post) {
    var answers = post.rep || [], age = ageInHours(post.created_at), matches = interestMatches(post.sub + " " + post.t, interestTerms);
    return (doubtFollowedIds.has(post.authorId) ? 4.5 : 0)
      + Math.min(matches, 2) * 3
      + (answers.length === 0 ? 2.5 : 0)
      + (answers.some(function (answer) { return answer.isAccepted; }) ? 1.2 : 0)
      + Math.min(answers.length, 3) * 0.35
      + Math.min(Math.log1p(post.likes || 0), 2.5) * 1.3
      + 2.5 / (1 + age / 120);
  });
  flist.innerHTML = list.length
    ? list.map(postHtml).join("")
    : user
    ? '<div class="empty">No doubts yet. Be the first to ask one.</div>'
      : '<div class="empty">Sign in to view saved doubts and post a question.</div>';
}
var learnerJourneyFocusAreas = ["Finding direction", "Building confidence", "Trying something new", "Making a decision", "Building a habit", "Speaking up", "Exploring interests", "Other"];
var learnerJourneyClarityLabels = ["Not clear yet", "A little clearer", "Getting clearer", "Mostly clear", "I know my next step"];
function learnerJourneyClarityOptions(selected) {
  return learnerJourneyClarityLabels.map(function (label, index) { var value = index + 1; return '<option value="' + value + '"' + (Number(selected) === value ? ' selected' : '') + '>' + value + ' · ' + esc(label) + '</option>'; }).join("");
}
function learnerJourneyChart(row) {
  var points = [{ clarity:Number(row.initial_clarity || 3), at:row.created_at, reflection:"Starting point" }].concat(Array.isArray(row.checkins) ? row.checkins : []);
  points = points.filter(function (point) { return Number(point.clarity) >= 1 && Number(point.clarity) <= 5; }).sort(function (a,b) { return new Date(a.at).getTime() - new Date(b.at).getTime(); }).slice(-20);
  if (!points.length) return '<p class="muted">Your check-ins will appear here.</p>';
  var xy = points.map(function (point,index) { return { x:points.length === 1 ? 250 : 42 + index * 416 / (points.length - 1), y:146 - (Number(point.clarity) - 1) * 27.5, point:point }; });
  var path = xy.map(function (point,index) { return (index ? "L" : "M") + point.x.toFixed(1) + " " + point.y.toFixed(1); }).join(" ");
  var date = function (value) { var parsed = new Date(value); return isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString(undefined,{month:"short",day:"numeric"}); };
  return '<div class="journey-chart-wrap"><svg class="journey-clarity-chart" viewBox="0 0 500 190" role="img" aria-label="Clarity check-ins over time, rated from one to five">' + [36,63.5,91,118.5,146].map(function (y,index) { return '<line x1="34" y1="' + y + '" x2="466" y2="' + y + '" class="journey-chart-gridline"/><text x="22" y="' + (y+4) + '" class="journey-chart-axis" text-anchor="end">' + (5-index) + '</text>'; }).join("") + '<path d="' + path + '" class="journey-chart-line"/>' + xy.map(function (point) { return '<circle cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="4.5" class="journey-chart-point"><title>' + esc(point.point.clarity + ' · ' + date(point.point.at)) + '</title></circle>'; }).join("") + '<text x="34" y="178" class="journey-chart-axis">' + esc(date(xy[0].point.at)) + '</text><text x="466" y="178" class="journey-chart-axis" text-anchor="end">' + esc(date(xy[xy.length-1].point.at)) + '</text></svg></div>';
}
function renderLearnerJourneyTracker(root,row,message) {
  if (!root) return;
  if (!row) {
    root.innerHTML = '<p class="journey-tracker-intro">Choose one thing you want to move forward on. It could be a decision, a new experience, or a habit you want to build.</p><form class="journey-tracker-form" data-journey-form="setup"><label>What are you working toward?<input name="journey_title" maxlength="140" placeholder="Example: feel ready to speak up in a group" required></label><label>What kind of next step is this?<select name="focus_area">' + learnerJourneyFocusAreas.map(function(area){return '<option value="'+esc(area)+'">'+esc(area)+'</option>';}).join("") + '</select></label><label>Where are you starting from?<textarea name="starting_point" maxlength="600" rows="2" placeholder="What feels uncertain or important right now?"></textarea></label><label>One small step to begin with<input name="next_step" maxlength="240" placeholder="Example: ask someone about their experience" required></label><label>How clear does your next step feel today?<select name="clarity">' + learnerJourneyClarityOptions(3) + '</select></label><button class="btn" type="submit">Start my journey</button><p class="journey-tracker-status" id="learnerJourneyStatus" role="status">' + esc(message || "Only you can see this tracker.") + '</p></form>';
    return;
  }
  var steps = Array.isArray(row.action_steps) ? row.action_steps : [], checks = Array.isArray(row.checkins) ? row.checkins : [], done = steps.filter(function(step){return !!step.done;}).length;
  var history = [{at:row.created_at,title:"Started · "+row.journey_title}].concat(checks.slice(-4).reverse().map(function(item){return {at:item.at,title:"Clarity "+item.clarity+"/5"+(item.reflection?" · "+item.reflection:"")};}),steps.filter(function(item){return item.done;}).slice(-4).reverse().map(function(item){return {at:item.completed_at,title:"Completed · "+item.title};})).sort(function(a,b){return new Date(b.at||0)-new Date(a.at||0);}).slice(0,8);
  root.innerHTML = '<div class="journey-tracker-overview"><div><span class="journey-focus-tag">'+esc(row.focus_area)+'</span><h3>'+esc(row.journey_title)+'</h3><p class="muted">'+esc(row.starting_point||"Your journey starts with the next step you choose.")+'</p></div><div class="journey-step-count"><b>'+done+'<span> / '+steps.length+'</span></b><small>steps completed</small></div></div><div class="journey-tracker-grid"><section class="journey-chart-card"><div class="journey-section-heading"><div><span class="community-kicker">YOUR CHECK-INS</span><h4>How clear does your next step feel?</h4></div><span class="journey-chart-scale">1 — 5</span></div>'+learnerJourneyChart(row)+'<p class="muted journey-chart-caption">Your own reflection over time. There is no score or comparison.</p></section><section class="journey-actions-card"><span class="community-kicker">SMALL STEPS ADD UP</span><h4>What you’re trying</h4><p class="journey-next-step"><b>Next step:</b> '+esc(row.next_step)+'</p>'+(steps.length?'<ol class="journey-action-list">'+steps.map(function(step){return '<li class="'+(step.done?'is-done':'')+'"><button type="button" data-journey-toggle="'+esc(step.id)+'" aria-pressed="'+!!step.done+'" aria-label="'+(step.done?'Reopen':'Mark complete')+' step: '+esc(step.title)+'">'+(step.done?'✓':'')+'</button><span>'+esc(step.title)+'</span></li>';}).join("")+'</ol>':'<p class="muted">Add small actions you can actually try, then mark them done.</p>')+'<form class="journey-inline-form" data-journey-form="step"><label class="visually-hidden" for="journeyNewStep">Add a small step</label><input id="journeyNewStep" name="step" maxlength="180" placeholder="Add a small step…" required'+(steps.length>=20?' disabled':'')+'><button class="btn ghost" type="submit"'+(steps.length>=20?' disabled':'')+'>Add</button></form></section></div><div class="journey-tracker-grid journey-tracker-lower"><section class="journey-checkin-card"><span class="community-kicker">PAUSE AND NOTICE</span><h4>Log a check-in</h4><form class="journey-tracker-form compact" data-journey-form="checkin"><label>How clear does your next step feel now?<select name="clarity">'+learnerJourneyClarityOptions(checks.length?checks[checks.length-1].clarity:row.initial_clarity)+'</select></label><label>What feels different, or what did you learn?<textarea name="reflection" maxlength="400" rows="2" placeholder="A short reflection is enough."></textarea></label><button class="btn" type="submit"'+(checks.length>=99?' disabled':'')+'>Save check-in</button></form></section><section class="journey-history-card"><span class="community-kicker">MILESTONES</span><h4>Your journey so far</h4><ol class="journey-history-list">'+history.map(function(item){var at=new Date(item.at);return '<li><time>'+(!isNaN(at.getTime())?esc(at.toLocaleDateString(undefined,{month:"short",day:"numeric"})):"")+'</time><span>'+esc(item.title)+'</span></li>';}).join("")+'</ol></section></div><details class="journey-edit-details"><summary>Adjust your goal or starting point</summary><form class="journey-tracker-form compact" data-journey-form="edit"><label>What are you working toward?<input name="journey_title" maxlength="140" value="'+esc(row.journey_title)+'" required></label><label>Focus area<select name="focus_area">'+learnerJourneyFocusAreas.map(function(area){return '<option value="'+esc(area)+'"'+(row.focus_area===area?' selected':'')+'>'+esc(area)+'</option>';}).join("")+'</select></label><label>Where did you start?<textarea name="starting_point" maxlength="600" rows="2">'+esc(row.starting_point||"")+'</textarea></label><label>Current next step<input name="next_step" maxlength="240" value="'+esc(row.next_step||"")+'" required></label><button class="btn ghost" type="submit">Save changes</button></form></details><p class="journey-tracker-status" id="learnerJourneyStatus" role="status">'+esc(message||"Your journey is private to you. Update it at your own pace.")+'</p>';
}
async function loadLearnerJourneyTracker(message) {
  var root=document.getElementById("learnerJourneyTrackerContent"); if(!root||!user||!canLearn(user)||!supabaseClient)return;
  root.innerHTML='<div class="local-loading">Loading your journey…</div>';
  var result=await supabaseClient.from("learner_journey_trackers").select("learner_id,journey_title,focus_area,starting_point,next_step,initial_clarity,action_steps,checkins,created_at,updated_at").eq("learner_id",user.id).maybeSingle();
  if(!root.isConnected)return;
  if(result.error){learnerJourneyTrackerRow=null;root.innerHTML='<p class="muted">Journey tracking needs the latest Meridian database update. Your profile is still available.</p>';return;}
  learnerJourneyTrackerRow=result.data||null; renderLearnerJourneyTracker(root,learnerJourneyTrackerRow,message);
}
async function saveLearnerJourneyTracker(row,message) {
  var result=await supabaseClient.from("learner_journey_trackers").upsert(row,{onConflict:"learner_id"});
  if(result.error){var status=document.getElementById("learnerJourneyStatus");if(status)status.textContent="Could not save your journey: "+authErrorText(result.error);document.querySelectorAll("#learnerJourneyTrackerContent button").forEach(function(button){button.disabled=false;});return;}
  await loadLearnerJourneyTracker(message||"Journey updated.");
}
document.getElementById("meBody").addEventListener("submit",async function(event){
  var form=event.target.closest("[data-journey-form]"); if(!form||!user||!canLearn(user))return; event.preventDefault();
  var data=new FormData(form), action=form.dataset.journeyForm, now=new Date().toISOString(), row=learnerJourneyTrackerRow;
  if(action==="setup"){var clarity=Number(data.get("clarity"));row={learner_id:user.id,journey_title:String(data.get("journey_title")||"").trim(),focus_area:String(data.get("focus_area")||"Finding direction"),starting_point:String(data.get("starting_point")||"").trim(),next_step:String(data.get("next_step")||"").trim(),initial_clarity:clarity,action_steps:[],checkins:[]};}
  else if(!row)return;
  else if(action==="edit")row=Object.assign({},row,{journey_title:String(data.get("journey_title")||"").trim(),focus_area:String(data.get("focus_area")||row.focus_area),starting_point:String(data.get("starting_point")||"").trim(),next_step:String(data.get("next_step")||"").trim()});
  else if(action==="step"){var title=String(data.get("step")||"").trim();if(!title||(row.action_steps||[]).length>=20)return;var stepId=window.crypto&&window.crypto.randomUUID?window.crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,8);row=Object.assign({},row,{action_steps:(row.action_steps||[]).concat([{id:stepId,title:title,done:false,created_at:now}])});}
  else if(action==="checkin"){var reflection=String(data.get("reflection")||"").trim();if((row.checkins||[]).length>=100)return;row=Object.assign({},row,{checkins:(row.checkins||[]).concat([{id:Date.now().toString(36),at:now,clarity:Number(data.get("clarity")),reflection:reflection}])});}
  form.querySelectorAll("button[type=submit]").forEach(function(button){button.disabled=true;});
  await saveLearnerJourneyTracker(row,action==="checkin"?"Check-in saved. Notice how your next step feels over time.":"Journey updated.");
});
document.getElementById("meBody").addEventListener("click",async function(event){
  var button=event.target.closest("[data-journey-toggle]");if(!button||!user||!learnerJourneyTrackerRow)return;
  var steps=(learnerJourneyTrackerRow.action_steps||[]).map(function(step){if(step.id!==button.dataset.journeyToggle)return step;return Object.assign({},step,{done:!step.done,completed_at:!step.done?new Date().toISOString():null});});
  button.disabled=true;await saveLearnerJourneyTracker(Object.assign({},learnerJourneyTrackerRow,{action_steps:steps}),"Nice work—your milestone is updated.");
});
function drawMe() {
  var h = "";
  if (!user) {
    h = '<div class="box me-signin-card"><div><span class="community-kicker">YOUR MERIDIAN PROFILE</span><h3>Sign in to see your page</h3><p class="muted">Your profile and community details live here.</p></div><button class="btn" data-go="signin">Sign in</button></div>';
  } else {
    var location = user.location || {};
    var locationText = [location.city, location.state, location.country].filter(Boolean).join(", ") || "Add your location";
    var guidance = user.guidance || {};
    var goalDecision = learnerGoalDecisionChoices.filter(function (item) { return item[0] === guidance.goal_decision; })[0];
    var guidanceDetail = canLearn(user)
      ? '<section class="me-guidance-goals"><h4>Guidance goals</h4><p><b>' + esc(goalDecision ? goalDecision[1] : "Add your goal") + '</b></p><p class="muted">Board: ' + esc(guidance.board || "Not set") + (guidance.target_exam ? '<br>Target exam: ' + esc(guidance.target_exam) : '') + (guidance.help_subjects && guidance.help_subjects.length ? '<br>Focus subjects: ' + esc(guidance.help_subjects.join(", ")) : '') + (guidance.preferred_languages && guidance.preferred_languages.length ? '<br>Languages: ' + esc(guidance.preferred_languages.join(", ")) : '') + '</p></section>'
      : '';
    h = '<div class="me-profile-page"><div class="me-profile-hero"><div class="me-cover" id="myProfileCover"></div><div class="me-identity-row"><div class="me-avatar">' + (user.avatarUrl ? '<img src="' + esc(user.avatarUrl) + '" alt="Profile photo">' : esc(ini(user.n))) + '</div><div class="me-identity-copy"><h3>' + esc(user.n) + '</h3><p>' + esc(accountTypeLabel(user.role)) + ' · Class ' + esc(String(user.grade || "—")) + '</p></div></div></div><div class="me-page-grid"><section class="box me-detail-panel"><h3>Account details</h3><dl class="me-detail-list"><div><dt>Email</dt><dd>' + esc(user.e) + '</dd></div><div><dt>Account type</dt><dd>' + esc(accountTypeLabel(user.role)) + '</dd></div><div><dt>Class</dt><dd>' + esc(String(user.grade || "—")) + '</dd></div><div><dt>School</dt><dd>' + esc(location.school || "Add your school") + '</dd></div><div><dt>Location</dt><dd>' + esc(locationText) + '</dd></div></dl></section><aside class="box me-control-panel"><h3>Profile settings</h3><p class="muted">Keep your profile photo, banner, school, and location up to date.</p><button class="btn me-edit-button" data-edit-details>Edit profile</button><div class="me-image-actions"><label class="btn ghost">Change profile photo<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-image="avatar"></label><label class="btn ghost">Change banner<input type="file" accept="image/jpeg,image/png,image/webp" data-profile-image="banner"></label></div><div class="me-community"><h4>Community</h4><div class="profile-social" id="myFollowStats">Loading followers…</div></div></aside></div></div>';
    h = h.replace(/<section class="box me-detail-panel">[\s\S]*?<\/section>/, '<section class="box me-detail-panel"><h3>Profile</h3><p>' + esc(accountTypeLabel(user.role)) + ' · Class ' + esc(String(user.grade || "—")) + '</p><p class="muted">School: ' + esc(location.school || "—") + '<br>Location: ' + esc(locationText) + '</p>' + guidanceDetail + '</section>');
    h = h.replace(/<aside class="box me-control-panel">[\s\S]*?<\/aside>/, '<aside class="box me-control-panel"><h3>Community</h3><div class="profile-social" id="myFollowStats">Loading followers…</div><a class="btn ghost" href="#settings">Account and profile settings</a></aside>');
    if (canLearn(user)) h += '<section class="box learner-journey-tracker" aria-labelledby="learnerJourneyHeading"><div class="journey-tracker-heading"><div><span class="community-kicker">YOUR NEXT BEARING</span><h2 id="learnerJourneyHeading">Your journey</h2><p class="muted">Track the steps you take toward something that matters to you.</p></div></div><div id="learnerJourneyTrackerContent"><div class="local-loading">Loading your journey…</div></div></section>';
  }
  document.getElementById("meBody").innerHTML = h;
  if (user && user.bannerUrl) {
    var cover = document.getElementById("myProfileCover");
    if (cover) cover.style.backgroundImage = 'url("' + user.bannerUrl.replace(/["\\\\]/g, "") + '")';
    enableProfileImageView(cover, user.bannerUrl, "profile banner");
  }
  if (user) enableProfileImageView(document.querySelector("#meBody .me-avatar"), user.avatarUrl, "profile photo");
  document.querySelectorAll('#meBody [data-profile-image]').forEach(function (input) { input.onchange = async function () { if (input.files[0]) await uploadProfileImage(input.files[0], input.dataset.profileImage); }; });
  if (user) loadProfileSocialForMe();
  if (user && canLearn(user)) loadLearnerJourneyTracker();
}
async function loadProfileSocialForMe() {
  var target = document.getElementById("myFollowStats"); if (!target || !user) return;
  var results = await Promise.all([
    supabaseClient.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", user.id),
    supabaseClient.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", user.id),
  ]);
  target.innerHTML = '<span><b>' + (results[0].count || 0) + '</b> followers</span><span><b>' + (results[1].count || 0) + '</b> following</span>';
}
document.getElementById("meBody").addEventListener("click", function (e) {
  var b = e.target.closest("[data-go]");
  if (!b) {
    if (e.target.closest("[data-edit-details]")) openOnboarding(false);
    return;
  }
  if (b.dataset.go === "signin") openSign();
  else openTutor();
});
dlg.addEventListener("close", function () {
  onboardingOpen = false;
  if (curRoute === "me") drawMe();
});
dlg.addEventListener("cancel", function (event) {
  if (dlg.dataset.setupRequired === "true") event.preventDefault();
});
var routes = ["welcome", "home", "feed", "profile", "doubts", "sessions", "pricing", "me", "settings", "dashboard"],
  names = {
    welcome: "Meridian",
    home: "Find Mentors",
    feed: "Feed",
    profile: "Tutor profile",
    doubts: "Doubts",
    sessions: "Study sessions",
    pricing: "Pricing",
    me: "My page",
    settings: "Settings",
    dashboard: "Tutor dashboard",
  };
function route() {
  var h = location.hash.replace("#", "");
  if (!user) {
    h = "welcome";
    if (location.hash) history.replaceState(null, document.title, location.pathname + location.search);
  } else if (!h || h === "welcome") {
    h = "feed";
    if (location.hash !== "#feed") history.replaceState(null, document.title, location.pathname + location.search + "#feed");
  }
  // Keep old mentor links working after making the directory the home page.
  if (h === "tutors") h = "home";
  if (routes.indexOf(h) < 0) h = "feed";
  if (h === "profile" && !activeTutorProfile) h = "feed";
  var isStudent = canLearn(user);
  if (isStudent && studentEntryPending) {
    studentEntryPending = false;
    h = canMentor(user) && activeWorkspace === "mentor" ? "dashboard" : "feed";
    if (location.hash !== "#" + h) history.replaceState(null, document.title, location.pathname + location.search + "#" + h);
  }
  if (h === "home" && canMentor(user) && !canLearn(user)) h = "dashboard";
  if (h === "home" && canLearn(user) && canMentor(user) && activeWorkspace === "mentor") h = "dashboard";
  if (h === "dashboard" && canLearn(user) && canMentor(user) && activeWorkspace !== "mentor") h = "home";
  if (h === "dashboard" && !canMentor(user)) h = "home";
  if (meridianRouteTransition.ready && !meridianRouteTransition.bypass && h !== curRoute && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    if (meridianRouteTransition.active) meridianRouteTransition.queued = true;
    else if (playMeridianRouteTransition()) return;
  }
  curRoute = h;
  meridianRouteTransition.ready = true;
  if (!meridianRouteTransition.active) meridianPendingSharedTransition = null;
  document.body.classList.toggle("public-mode", !user);
  document.dispatchEvent(new Event("meridian:public-mode-change"));
  document.body.classList.toggle("home-feed", h === "feed");
  document.querySelectorAll("[data-v]").forEach(function (el) {
    el.hidden = el.dataset.v.split(" ").indexOf(h) < 0;
    el.classList.remove("meridian-route-enter");
    if (!el.hidden && h !== "welcome" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      void el.offsetWidth;
      el.classList.add("meridian-route-enter");
    }
  });
  document.dispatchEvent(new CustomEvent("meridian:view-change", { detail: { route: h } }));
  document.querySelectorAll("iframe[data-meridian-paper]").forEach(function (frame) {
    var visible = !frame.closest("[data-v][hidden]");
    var nextSrc = visible ? frame.dataset.paperSrc : "about:blank";
    if (frame.getAttribute("src") !== nextSrc) frame.setAttribute("src", nextSrc);
  });
  document.querySelectorAll("[data-nav]").forEach(function (a) {
    if (a.dataset.nav === (h === "profile" ? "home" : h)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = h === "welcome" ? "Meridian — Find your bearings" : names[h] + " | Meridian";
  if (h === "doubts") {
    if (user) loadDoubtsFromSupabase();
    else drawFeed();
  }
  if (h === "profile") renderTutorProfilePage();
  if (h === "feed") loadSocialFeed();
  if (h === "sessions") loadPeerSessionsPage();
  if (h === "settings") loadPeerSettingsPage();
  if (h === "me") drawMe();
  if (h === "dashboard") drawTutorDashboard();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
dlg.addEventListener("cancel", function (event) {
  if (dlg.classList.contains("auth-screen") && !user) event.preventDefault();
});
drawFeed();
route();
document.addEventListener("click", function (event) {
  var trigger = event.target.closest("[data-auth-open]");
  if (!trigger) return;
  event.preventDefault();
  openSign(trigger.dataset.authOpen);
});
fetch("config/version.json", { cache: "no-store" }).then(function (response) {
  if (!response.ok) throw new Error("Version file unavailable");
  return response.json();
}).then(function (versionInfo) {
  var versionLabel = document.getElementById("appVersion");
  if (versionLabel && versionInfo.version) versionLabel.textContent = "v" + versionInfo.version;
}).catch(function () {});

/* Step 1c account-menu open/close behavior. Existing menu item actions remain untouched. */
(function () {
  var menu = document.getElementById("accountMenu");
  var toggle = document.getElementById("accountMenuToggle");
  var dockToggle = document.getElementById("accountMenuDockToggle");
  var mobileMe = document.querySelector('.tabbar [data-nav="me"]');
  if (!menu || !toggle) return;
  var lastTrigger = toggle;

  function setMenuOpen(open, trigger) {
    if (trigger) lastTrigger = trigger;
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (dockToggle) dockToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && lastTrigger === dockToggle) {
      var triggerRect = dockToggle.getBoundingClientRect();
      var menuWidth = menu.getBoundingClientRect().width;
      menu.style.position = "fixed";
      menu.style.left = Math.max(8, Math.min(triggerRect.left, window.innerWidth - menuWidth - 8)) + "px";
      menu.style.top = (triggerRect.bottom + 8) + "px";
      menu.style.right = "auto";
    } else {
      menu.style.position = ""; menu.style.left = ""; menu.style.top = ""; menu.style.right = "";
    }
    var mobileToggle = document.querySelector('.tabbar [aria-controls="accountMenu"]');
    if (mobileToggle) mobileToggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  toggle.addEventListener("click", function () {
    setMenuOpen(menu.hidden, toggle);
  });
  if (dockToggle) dockToggle.addEventListener("click", function () { setMenuOpen(menu.hidden, dockToggle); });

  if (mobileMe) mobileMe.addEventListener("click", function () {
    if (window.matchMedia("(max-width: 760px)").matches) setMenuOpen(true, mobileMe);
  });

  menu.addEventListener("click", function (event) {
    if (event.target.closest("a, button")) setMenuOpen(false);
  });

  document.addEventListener("click", function (event) {
    if (menu.hidden || menu.contains(event.target) || toggle.contains(event.target) || (dockToggle && dockToggle.contains(event.target)) || (mobileMe && mobileMe.contains(event.target))) return;
    setMenuOpen(false);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || menu.hidden) return;
    setMenuOpen(false);
    lastTrigger.focus();
  });
})();

document.addEventListener("click", async function (event) {
  var resendButton = event.target.closest("[data-guardian-consent-resend]");
  if (!resendButton || !user || !supabaseClient) return;
  resendButton.disabled = true;
  var status = document.getElementById("guardianConsentStatusText");
  if (status) status.textContent = "Sending a secure confirmation link…";
  var result = await supabaseClient.functions.invoke("meridian-guardian-consent", { body: { action: "request" } });
  if (result.error) {
    if (status) status.textContent = await functionResultErrorText(result);
    resendButton.disabled = false;
    return;
  }
  if ((result.data || {}).status === "confirmed") {
    user.safety = user.safety || {};
    user.safety.guardian_consent_verified_at = new Date().toISOString();
    if (status) status.textContent = "Parent or guardian confirmation is already recorded.";
    resendButton.remove();
    return;
  }
  if (status) status.textContent = "Email sent from Meridian. Ask your parent or guardian to check their inbox and choose Confirm or Cancel.";
  resendButton.textContent = "Email sent";
  resendButton.disabled = false;
});
