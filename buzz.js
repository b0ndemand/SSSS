const PEER_PREFIX = "sssslardi-buzz-";
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}$/;
const SESSION_KEY = "ssss-buzzer";

const views = ["join", "team", "buzz", "ended"].reduce((all, name) => {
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

let peer = null;
let connection = null;
let code = null;
let teams = [];
let myTeam = null;
let welcomed = false;
let current = null;
let sentThisRound = false;
let reconnectTimerId = null;
let wakeLock = null;

function show(name) {
  Object.entries(views).forEach(([view, element]) => { element.hidden = view !== name; });
}

function saveSession() {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, team: myTeam }));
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

function join(newCode) {
  clearTimeout(reconnectTimerId);
  if (newCode !== code) {
    welcomed = false;
    teams = [];
  }
  code = newCode;
  saveSession();
  showJoinError("");
  joinButton.disabled = true;
  joinButton.textContent = "Forbinder …";
  if (!peer || peer.destroyed) {
    peer = new Peer({ debug: 0 });
    peer.on("open", openConnection);
    peer.on("disconnected", () => {
      if (!peer.destroyed) setTimeout(() => peer.disconnected && !peer.destroyed && peer.reconnect(), 2000);
    });
    peer.on("error", handlePeerError);
  } else if (peer.open) {
    openConnection();
  }
}

function openConnection() {
  if (!code) return;
  const previous = connection;
  connection = null;
  previous?.close();
  const conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: "json" });
  connection = conn;
  conn.on("open", () => {
    if (connection !== conn) return;
    conn.send({ type: "hello" });
    if (myTeam !== null) conn.send({ type: "join", team: myTeam });
  });
  conn.on("data", data => {
    if (connection === conn) handleMessage(data);
  });
  const lost = () => {
    if (connection !== conn) return;
    connection = null;
    connectionLost();
  };
  conn.on("close", lost);
  conn.on("error", lost);
}

function handlePeerError(error) {
  if (error.type === "peer-unavailable") {
    if (!welcomed) {
      showJoinError("Fandt intet spil med den kode. Tjek koden på skærmen.");
      code = null;
      saveSession();
      show("join");
    } else {
      connectionLost();
    }
  } else if (error.type === "browser-incompatible") {
    showJoinError("Denne browser understøtter ikke buzzere. Prøv Safari eller Chrome.");
  } else if (!welcomed) {
    showJoinError("Kunne ikke forbinde. Tjek internetforbindelsen, og prøv igen.");
  } else {
    connectionLost();
  }
}

function connectionLost() {
  if (!code || views.ended.hidden === false) return;
  buzzButton.disabled = true;
  buzzButton.textContent = "Vent";
  buzzButton.dataset.state = "offline";
  setStatus("Forbindelsen blev afbrudt – prøver igen …");
  clearTimeout(reconnectTimerId);
  reconnectTimerId = setTimeout(() => {
    if (!code) return;
    if (peer && !peer.destroyed && peer.open) openConnection();
    else join(code);
  }, 2500);
}

function handleMessage(data) {
  if (!data || typeof data !== "object") return;
  if (data.type === "welcome") {
    welcomed = true;
    teams = Array.isArray(data.teams) ? data.teams.slice(0, 8) : [];
    document.body.dataset.visualTheme = data.visualTheme === "classic" ? "classic" : "newyear";
    document.querySelector("#phone-title").textContent = String(data.quiz || "SexyLardi's Super Sjove Spørgeleg");
    joinButton.disabled = false;
    joinButton.textContent = "Deltag";
    if (myTeam === null || myTeam >= teams.length) {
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
  } else if (data.type === "ended") {
    code = null;
    myTeam = null;
    welcomed = false;
    saveSession();
    connection?.close();
    connection = null;
    show("ended");
  }
}

function renderTeams() {
  teamList.replaceChildren(...teams.map((team, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "buzz-team-choice team-colored";
    button.style.setProperty("--team-color", /^#[0-9a-f]{6}$/i.test(team.color) ? team.color : "#3478db");
    button.textContent = String(team.name || `Hold ${index + 1}`);
    button.addEventListener("click", () => {
      myTeam = index;
      saveSession();
      renderMyTeam();
      buzzButton.disabled = true;
      buzzButton.textContent = "Vent";
      setStatus("");
      show("buzz");
      connection?.send({ type: "join", team: index });
      requestWakeLock();
    });
    return button;
  }));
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
  if (buzzButton.disabled || sentThisRound || current?.phase !== "open" || !connection?.open) return;
  sentThisRound = true;
  connection.send({ type: "buzz" });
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
  connection?.send({ type: "leave" });
  renderTeams();
  show("team");
});

document.querySelector("#rejoin").addEventListener("click", () => {
  codeInput.value = "";
  showJoinError("");
  show("join");
  codeInput.focus();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (myTeam !== null) requestWakeLock();
  if (code && welcomed && !connection?.open) connectionLost();
});

if (typeof Peer === "undefined") {
  showJoinError("Buzzeren kunne ikke indlæses. Tjek internetforbindelsen, og genindlæs siden.");
} else {
  const session = loadSession();
  const fromUrl = normalizeCode(new URLSearchParams(location.search).get("kode"));
  const startCode = CODE_PATTERN.test(fromUrl) ? fromUrl : CODE_PATTERN.test(session.code || "") ? session.code : "";
  codeInput.value = startCode;
  if (startCode) {
    if (session.code === startCode && Number.isInteger(session.team)) myTeam = session.team;
    join(startCode);
  }
}
