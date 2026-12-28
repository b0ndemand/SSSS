const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}$/;
const SESSION_KEY = "ssss-buzzer";
const WELCOME_TIMEOUT = 7000;
const HOST_TIMEOUT = 10000;
const SYNC_INTERVAL = 3000;
const SYNC_SAMPLES = 10;

const views = ["join", "team", "buzz", "host", "ended"].reduce((all, name) => {
  all[name] = document.querySelector(`#${name}-view`);
  return all;
}, {});
const joinForm = document.querySelector("#join-form");
const codeInput = document.querySelector("#join-code");
const joinButton = document.querySelector("#join-button");
const joinError = document.querySelector("#join-error");
const teamList = document.querySelector("#team-list");
const buzzButton = document.querySelector("#buzz-button");
const buzzMessage = document.querySelector("#buzz-message");

let client = null;
let brokerIndex = 0;
let brokersTried = 0;
let phoneId = null;
let code = null;
let teams = [];
let myTeam = null;
let welcomed = false;
let current = null;
let sentThisRound = false;
let welcomeTimerId = null;
let lastHostAt = 0;
let offline = false;
let syncSamples = [];
let wakeLock = null;
let isHost = false;
let pendingHost = false;
let hostViewState = null;
let hostLoginTimer = null;
let allowBuzzers = true;
let allowHost = false;

function show(name) {
  Object.entries(views).forEach(([view, element]) => { element.hidden = view !== name; });
}

function saveSession() {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, team: myTeam, phone: phoneId, isHost }));
  } catch (_) {}
}

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || {};
  } catch (_) {
    return {};
  }
}

function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

function showJoinError(message) {
  joinError.textContent = message;
  joinError.hidden = !message;
  joinButton.disabled = false;
  joinButton.textContent = "Deltag";
}

function setStatus(message) {
  buzzMessage.textContent = message;
}

function clock() {
  return performance.timeOrigin + performance.now();
}

function hostOffset() {
  if (!syncSamples.length) return null;
  return syncSamples.reduce((best, sample) => sample.rtt < best.rtt ? sample : best).offset;
}

function sendToHost(message) {
  if (!client?.up || !code) return false;
  return client.publish(SSSS_RELAY.hostTopic(code), { ...message, from: phoneId });
}

function sendHello() {
  sendToHost({ type: "hello" });
  if (isHost) sendToHost({ type: "host-join" });
  else if (myTeam !== null) sendToHost({ type: "join", team: myTeam });
  sendSync();
}

function sendSync() {
  sendToHost({ type: "sync", t0: clock() });
}

function connectClient() {
  client?.close();
  const joinCode = code;
  client = new SSSS_RELAY.RelayClient(SSSS_RELAY.BROKERS[brokerIndex], {
    onMessage: (_, data) => {
      if (code === joinCode) handleMessage(data);
    },
    onStatus: up => {
      if (code !== joinCode) return;
      if (up) sendHello();
      else if (welcomed) connectionLost();
    }
  });
  client.subscribe(SSSS_RELAY.phoneTopic(code, phoneId));
  client.subscribe(SSSS_RELAY.allTopic(code));
  clearTimeout(welcomeTimerId);
  welcomeTimerId = setTimeout(welcomeTimedOut, WELCOME_TIMEOUT);
}

function welcomeTimedOut() {
  if (welcomed || !code) return;
  brokersTried += 1;
  brokerIndex = (brokerIndex + 1) % SSSS_RELAY.BROKERS.length;
  if (brokersTried < SSSS_RELAY.BROKERS.length) {
    connectClient();
    return;
  }
  client?.close();
  client = null;
  code = null;
  saveSession();
  showJoinError("Fandt intet spil med den kode. Tjek koden på skærmen, og at spillet er startet med buzzere.");
  show("join");
}

function join(newCode) {
  if (newCode !== code) {
    welcomed = false;
    teams = [];
    isHost = false;
    pendingHost = false;
    clearTimeout(hostLoginTimer);
    document.querySelector("#host-join").disabled = false;
  }
  code = newCode;
  brokersTried = 0;
  syncSamples = [];
  offline = false;
  saveSession();
  showJoinError("");
  joinButton.disabled = true;
  joinButton.textContent = "Forbinder …";
  connectClient();
}

function connectionLost() {
  if (!code || views.ended.hidden === false || offline) return;
  offline = true;
  buzzButton.disabled = true;
  buzzButton.textContent = "Vent";
  buzzButton.dataset.state = "offline";
  setStatus("Forbindelsen blev afbrudt – prøver igen …");
  document.querySelector("#host-status").textContent = "Forbindelsen blev afbrudt – prøver igen …";
  document.querySelector("#host-controls").replaceChildren();
  document.querySelector("#host-answer").hidden = true;
  hostViewState = null;
}

function hostHeard() {
  lastHostAt = Date.now();
  if (!offline) return;
  offline = false;
  if (current) renderState(current);
  else setStatus("");
}

setInterval(() => {
  if (!code || !welcomed) return;
  const silence = Date.now() - lastHostAt;
  if (silence > HOST_TIMEOUT * 2.5) {
    // The broker may be down: try the other one (the game screen listens on all of them).
    brokerIndex = (brokerIndex + 1) % SSSS_RELAY.BROKERS.length;
    lastHostAt = Date.now() - HOST_TIMEOUT;
    connectClient();
  } else if (silence > HOST_TIMEOUT) {
    connectionLost();
    sendHello();
  } else {
    sendSync();
  }
}, SYNC_INTERVAL);

function handleMessage(data) {
  if (!data || typeof data !== "object") return;
  if (data.type === "host") {
    sendHello();
    return;
  }
  if (data.type !== "ended") hostHeard();
  if (data.type === "sync") {
    const t1 = clock();
    const t0 = Number(data.t0);
    const hostTime = Number(data.t);
    if (!Number.isFinite(t0) || !Number.isFinite(hostTime) || t1 < t0 || t1 - t0 > 5000) return;
    syncSamples.push({ rtt: t1 - t0, offset: hostTime - (t0 + t1) / 2 });
    if (syncSamples.length > SYNC_SAMPLES) syncSamples.shift();
    if (syncSamples.length < 4) setTimeout(sendSync, 250);
  } else if (data.type === "welcome") {
    clearTimeout(welcomeTimerId);
    welcomed = true;
    teams = Array.isArray(data.teams) ? data.teams.slice(0, 8) : [];
    allowBuzzers = data.buzzers !== false;
    allowHost = !!data.hostPhone;
    document.body.dataset.visualTheme = data.visualTheme === "classic" ? "classic" : "newyear";
    document.querySelector("#phone-title").textContent = String(data.quiz || "SexyLardi's Super Sjove Spørgeleg");
    joinButton.disabled = false;
    joinButton.textContent = "Deltag";
    if (isHost && allowHost) {
      show("host");
      sendToHost({ type: "host-join" });
    } else if (myTeam === null || myTeam >= teams.length) {
      isHost = false;
      myTeam = null;
      renderTeams();
      show("team");
    } else {
      renderMyTeam();
      show("buzz");
    }
  } else if (data.type === "state") {
    if (data.team !== myTeam || myTeam === null) return;
    renderState(data);
  } else if (data.type === "host-accepted") {
    if (!pendingHost && !isHost) return;
    clearTimeout(hostLoginTimer);
    pendingHost = false;
    isHost = true;
    myTeam = null;
    saveSession();
    document.querySelector("#host-join").disabled = false;
    document.querySelector("#host-error").hidden = true;
    document.querySelector("#host-status").textContent = "";
    show("host");
    requestWakeLock();
  } else if (data.type === "host-rejected") {
    if (!pendingHost && !isHost) return;
    clearTimeout(hostLoginTimer);
    pendingHost = false;
    isHost = false;
    saveSession();
    document.querySelector("#host-join").disabled = false;
    document.querySelector("#host-error").textContent = "Quizmastertelefon er ikke slået til i spillet.";
    document.querySelector("#host-error").hidden = false;
    renderTeams();
    show("team");
  } else if (data.type === "host-answer" && isHost) {
    renderHost(data);
  } else if (data.type === "host-error" && isHost) {
    document.querySelector("#host-status").textContent = String(data.message || "Handlingen kunne ikke udføres.");
  } else if (data.type === "ended") {
    code = null;
    myTeam = null;
    welcomed = false;
    current = null;
    isHost = false;
    pendingHost = false;
    hostViewState = null;
    clearTimeout(hostLoginTimer);
    document.querySelector("#host-join").disabled = false;
    saveSession();
    clearTimeout(welcomeTimerId);
    client?.close();
    client = null;
    show("ended");
  }
}

function renderTeams() {
  document.querySelector("#team-view-title").textContent = allowBuzzers ? "Vælg jeres hold" : "Vælg rolle";
  teamList.replaceChildren(...(allowBuzzers ? teams : []).map((team, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "buzz-team-choice team-colored";
    button.style.setProperty("--team-color", /^#[0-9a-f]{6}$/i.test(team.color) ? team.color : "#3478db");
    button.textContent = String(team.name || `Hold ${index + 1}`);
    button.addEventListener("click", () => {
      pendingHost = false;
      clearTimeout(hostLoginTimer);
      document.querySelector("#host-join").disabled = false;
      myTeam = index;
      saveSession();
      renderMyTeam();
      buzzButton.disabled = true;
      buzzButton.textContent = "Vent";
      setStatus("");
      show("buzz");
      sendToHost({ type: "join", team: index });
      requestWakeLock();
    });
    return button;
  }));
  document.querySelector("#host-join").hidden = !allowHost;
}

function renderHost(data) {
  const view = data.view;
  if (!view || typeof view !== "object") return;
  const snapshot = JSON.stringify({ view, answer: data.answer });
  if (snapshot === hostViewState) return;
  hostViewState = snapshot;
  document.querySelector("#host-status").textContent = "";
  document.querySelector("#host-view-title").textContent = String(view.title || "");
  document.querySelector("#host-question").textContent = String(view.question || "");
  const answer = document.querySelector("#host-answer");
  answer.hidden = typeof data.answer !== "string";
  document.querySelector("#host-answer-text").textContent = data.answer || "";
  const selected = document.querySelector("#host-selected");
  selected.hidden = !view.selected;
  selected.textContent = view.selected ? `${view.selected} skal svare` : "";
  const controls = document.querySelector("#host-controls");
  controls.replaceChildren();
  let group = "";
  const categories = new Map();
  (Array.isArray(view.actions) ? view.actions : []).forEach(action => {
    const tile = /^tile:(\d+):\d+$/.exec(action.id);
    let container = controls;
    if (tile) {
      if (!categories.has(tile[1])) {
        const category = document.createElement("section");
        category.className = "host-category";
        const heading = document.createElement("h4");
        heading.textContent = String(action.group);
        const points = document.createElement("div");
        points.className = "host-category-points";
        category.append(heading, points);
        controls.appendChild(category);
        categories.set(tile[1], points);
      }
      container = categories.get(tile[1]);
    } else if (action.group && action.group !== group) {
      group = action.group;
      const heading = document.createElement("h4");
      heading.textContent = String(group);
      controls.appendChild(heading);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary host-action";
    button.textContent = tile ? String(action.label).replace(/\s+point$/i, "") : String(action.label);
    if (tile) button.setAttribute("aria-label", `${action.group} – ${action.label}`);
    button.addEventListener("click", () => {
      if (offline || !sendToHost({ type: "host-action", action: action.id, screen: view.screen })) {
        document.querySelector("#host-status").textContent = "Ingen forbindelse – prøv igen.";
      }
    });
    container.appendChild(button);
  });
  [...categories.entries()]
    .sort(([a], [b]) => Number(b) - Number(a))
    .forEach(([, points]) => controls.prepend(points.parentElement));
  (Array.isArray(view.wagers) ? view.wagers : []).forEach(wager => {
    const label = document.createElement("label");
    label.textContent = `Indsats for ${wager.name} (maks. ${wager.max})`;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = String(wager.max);
    input.step = "1";
    input.value = String(wager.value);
    input.addEventListener("change", () => {
      if (!input.reportValidity()) return;
      if (!sendToHost({ type: "host-wager", team: wager.team, value: input.value, screen: view.screen })) {
        document.querySelector("#host-status").textContent = "Ingen forbindelse – prøv igen.";
      }
    });
    label.appendChild(input);
    controls.appendChild(label);
  });
}

function renderMyTeam() {
  const team = teams[myTeam];
  if (!team) return;
  const badge = document.querySelector("#my-team");
  badge.style.setProperty("--team-color", /^#[0-9a-f]{6}$/i.test(team.color) ? team.color : "#3478db");
  document.querySelector("#my-team-name").textContent = String(team.name);
}

function renderState(next) {
  const wasOpen = current?.phase === "open";
  current = next;
  if (next.phase !== "open") sentThisRound = false;
  if (next.phase === "open" && !wasOpen) sentThisRound = false;
  document.querySelector("#my-team-score").textContent = Number.isFinite(next.score) ? `${next.score} point` : "";
  const buzzedName = next.buzzedTeam !== null && teams[next.buzzedTeam] ? teams[next.buzzedTeam].name : "Et andet hold";
  let label = "Vent";
  let message = "Vent på næste spørgsmål …";
  let stateName = "idle";
  let enabled = false;
  if (next.phase === "open" && next.lockedOut) {
    message = "Forkert svar – I er ude af dette spørgsmål.";
    stateName = "locked";
  } else if (next.phase === "open") {
    label = "Buzz!";
    message = sentThisRound ? "Sendt …" : "Tryk, hvis I kender svaret!";
    stateName = "open";
    enabled = !sentThisRound;
  } else if (next.phase === "buzzed" && next.buzzedTeam === myTeam) {
    label = "Først!";
    message = "I var først – svar nu!";
    stateName = "winner";
    navigator.vibrate?.([80, 60, 160]);
  } else if (next.phase === "buzzed") {
    message = `${buzzedName} var først.`;
    stateName = "late";
  } else if (next.lockedOut) {
    message = "Forkert svar – I er ude af dette spørgsmål.";
    stateName = "locked";
  }
  buzzButton.textContent = label;
  buzzButton.disabled = !enabled;
  buzzButton.dataset.state = stateName;
  setStatus(message);
}

function buzz(event) {
  event?.preventDefault();
  if (buzzButton.disabled || sentThisRound || current?.phase !== "open" || offline || !client?.up) return;
  const offset = hostOffset();
  sentThisRound = true;
  sendToHost({ type: "buzz", at: offset === null ? null : clock() + offset });
  navigator.vibrate?.(40);
  buzzButton.disabled = true;
  buzzButton.dataset.state = "sent";
  setStatus("Sendt …");
}

async function requestWakeLock() {
  try {
    if (!wakeLock && "wakeLock" in navigator) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch (_) {}
}

joinForm.addEventListener("submit", event => {
  event.preventDefault();
  const value = normalizeCode(codeInput.value);
  codeInput.value = value;
  if (!CODE_PATTERN.test(value)) {
    showJoinError("Koden består af 4 tegn – se den på skærmen.");
    return;
  }
  myTeam = null;
  isHost = false;
  join(value);
});

codeInput.addEventListener("input", () => {
  codeInput.value = normalizeCode(codeInput.value);
  showJoinError("");
});

buzzButton.addEventListener("pointerdown", buzz);
buzzButton.addEventListener("click", buzz);

document.querySelector("#change-team").addEventListener("click", () => {
  myTeam = null;
  saveSession();
  sendToHost({ type: "leave" });
  renderTeams();
  show("team");
});

document.querySelector("#host-join").addEventListener("click", () => {
  document.querySelector("#host-error").hidden = true;
  if (sendToHost({ type: "host-join" })) {
    pendingHost = true;
    document.querySelector("#host-join").disabled = true;
    clearTimeout(hostLoginTimer);
    hostLoginTimer = setTimeout(() => {
      pendingHost = false;
      document.querySelector("#host-join").disabled = false;
      document.querySelector("#host-error").textContent = "Intet svar fra spillet. Tjek forbindelsen og prøv igen.";
      document.querySelector("#host-error").hidden = false;
    }, WELCOME_TIMEOUT);
  } else {
    document.querySelector("#host-error").textContent = "Ingen forbindelse – prøv igen.";
    document.querySelector("#host-error").hidden = false;
  }
});

document.querySelector("#rejoin").addEventListener("click", () => {
  codeInput.value = "";
  showJoinError("");
  show("join");
  codeInput.focus();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (myTeam !== null || isHost) requestWakeLock();
  if (code && welcomed) sendHello();
});

window.addEventListener("pagehide", () => sendToHost({ type: "bye" }));

if (typeof SSSS_RELAY === "undefined" || typeof WebSocket === "undefined") {
  showJoinError("Buzzeren kunne ikke indlæses. Tjek internetforbindelsen, og genindlæs siden.");
} else {
  const session = loadSession();
  phoneId = typeof session.phone === "string" && /^[a-z0-9]{12}$/.test(session.phone) ? session.phone : SSSS_RELAY.randomId(12);
  const fromUrl = normalizeCode(new URLSearchParams(location.search).get("kode"));
  const startCode = CODE_PATTERN.test(fromUrl) ? fromUrl : CODE_PATTERN.test(session.code || "") ? session.code : "";
  codeInput.value = startCode;
  saveSession();
  if (startCode) {
    join(startCode);
    if (session.code === startCode) {
      if (Number.isInteger(session.team)) myTeam = session.team;
      if (session.isHost === true || typeof session.hostCode === "string") isHost = true;
    }
  }
}
