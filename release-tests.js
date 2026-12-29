const root = new URL("./", location.href);
const fixtures = [];
const results = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const read = name => fetch(new URL(name, root)).then(response => {
  if (!response.ok) throw new Error(`Cannot read ${name}: ${response.status}`);
  return response.text();
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(condition, message) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (condition()) return;
    await sleep(100);
  }
  throw new Error(message);
}

async function fixture(html, saved = null, width = 390) {
  const frame = document.createElement("iframe");
  frame.style.cssText = `position:fixed;left:-10000px;width:${width}px;height:844px`;
  document.body.append(frame);
  fixtures.push(frame);
  const data = JSON.stringify(saved ? { "yearly-trivia-game-v1": JSON.stringify(saved) } : {})
    .replaceAll("<", "\\u003c");
  const boot = `<base href="${root.href}"><script>
    for (const key of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, key, { value: {
        data: ${data}, full: false,
        getItem(key) { return this.data[key] || null; },
        setItem(key, value) {
          if (this.full) throw new DOMException("full", "QuotaExceededError");
          this.data[key] = String(value);
        }
      }});
    }
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => query.includes("prefers-reduced-motion")
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : originalMatchMedia(query);
    window.errors = [];
    addEventListener("error", event => errors.push(event.message));
    addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
  <\/script>`;
  await new Promise(resolve => {
    frame.onload = resolve;
    frame.srcdoc = html.replace("<head>", "<head>" + boot);
  });
  assert(!frame.contentWindow.errors.length, frame.contentWindow.errors.join("\n"));
  return frame;
}

async function test(name, run) {
  const start = fixtures.length;
  try {
    await run();
    for (const frame of fixtures.slice(start)) {
      assert(!frame.contentWindow.errors.length, frame.contentWindow.errors.join("\n"));
    }
    results.push({ name, passed: true });
  } catch (error) {
    results.push({ name, passed: false, error: String(error), stack: error.stack });
  } finally {
    fixtures.splice(start).forEach(frame => frame.remove());
  }
  document.querySelector("#results").textContent = JSON.stringify(results, null, 2);
}

function recordingBlob() {
  const samples = 1600, bytes = new ArrayBuffer(44 + samples * 2), view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((character, index) =>
    view.setUint8(offset + index, character.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true);
  text(8, "WAVE"); text(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index++) {
    view.setInt16(44 + index * 2, Math.sin(index * Math.PI / 10) * 1000, true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

function localRelay(html) {
  return html.replace(/<script src="relay.js\?v=3"><\/script>/, `<script>
    const SSSS_RELAY = (() => {
      class RelayClient {
        constructor(url, callbacks) {
          this.url = url; this.callbacks = callbacks; this.topics = new Set();
          this.up = false; parent.relayClients.push(this);
          setTimeout(() => { if (!this.closed) { this.up = true; callbacks.onStatus(true); } }, 10);
        }
        subscribe(topic) { this.topics.add(topic); }
        publish(topic, data) {
          if (!this.up) return false;
          for (const client of parent.relayClients) {
            if (client.up && client.url === this.url && client.topics.has(topic)) {
              setTimeout(() => { if (client.up) client.callbacks.onMessage(topic, structuredClone(data)); }, 0);
            }
          }
          return true;
        }
        close() { this.closed = true; this.up = false; }
      }
      return { RelayClient, BROKERS: ["one", "two"], SOUND_MAX_BYTES: 32768, SOUND_MAX_DURATION_MS: 2000,
        randomId: (length = 12) => Array.from(crypto.getRandomValues(new Uint8Array(length)),
          byte => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join(""),
        hostTopic: code => "h/" + code, allTopic: code => "a/" + code,
        phoneTopic: (code, phone) => "p/" + code + "/" + phone };
    })();
  <\/script>`);
}

async function run() {
  const [html, initial] = await Promise.all([read("index.html"), read("initial-state.js")]);
  const seed = new Function(initial + "; return INITIAL_STATE;")();

  await test("Older saved games preserve edited finals and defer updates until end-game", async () => {
    const saved = structuredClone(seed);
    for (const version of [2, 3, 4, 5]) delete saved[`quizQuestions2026v${version}Migrated`];
    saved.themes[0].finalClue = { clue: "My custom final", answer: "My custom answer" };
    saved.game = { activePlayer: 0, usedClues: [], skaalClues: [], buzzers: false, hostPhone: false };
    const frame = await fixture(html, saved);
    const w = frame.contentWindow, d = frame.contentDocument;
    assert(w.eval("state.themes[0].finalClue.clue") === "My custom final", "Final changed on load");
    assert(w.eval("!state.quizQuestions2026v5Migrated && !state.photoQuestionsMigrated"), "Updates ran during game");
    assert(w.eval("JSON.stringify(state.themes)") === JSON.stringify(saved.themes), "Questions changed during game");
    d.querySelector("#finish-game").click();
    d.querySelector("#end-game").click();
    d.querySelector("#confirm-end-game").click();
    assert(w.eval("!state.game && state.quizQuestions2026v5Migrated && state.photoQuestionsMigrated"), "Updates not applied");
    assert(w.eval("state.themes[0].finalClue.clue") === "My custom final", "Final changed after ending game");
  });

  await test("Legacy names, blank finals and final images are preserved", async () => {
    for (const finalClue of [
      { clue: "My final", answer: "My answer" },
      { clue: "", answer: "" },
      { clue: "", answer: "", image: "existing-image" }
    ]) {
      const saved = structuredClone(seed);
      saved.themes[0].name = "The Year That Passed";
      saved.themes[0].finalClue = finalClue;
      for (const version of [2, 3, 4, 5]) delete saved[`quizQuestions2026v${version}Migrated`];
      const frame = await fixture(html, saved);
      assert(frame.contentWindow.eval("JSON.stringify(state.themes[0].finalClue)") === JSON.stringify(finalClue), "Final overwritten");
    }
  });

  await test("Storage failures are visible across screens; retry saves pending edits", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    d.querySelector("#edit-themes").click();
    w.localStorage.full = true;
    const field = d.querySelector(".clue-text-input");
    field.value = "Keep my unsaved edit";
    field.dispatchEvent(new w.Event("input", { bubbles: true }));
    assert(!d.querySelector("#storage-warning").hidden, "No storage warning");
    d.querySelector("#back-setup").click();
    assert(!d.querySelector("#storage-warning").hidden, "Warning lost on screen change");
    w.localStorage.full = false;
    d.querySelector("#retry-save").click();
    assert(d.querySelector("#storage-warning").hidden, "Warning not cleared after save");
    const saved = JSON.parse(w.localStorage.getItem("yearly-trivia-game-v1"));
    assert(saved.themes[0].categories[0].clues[0].clue === field.value, "Edit not persisted");
  });

  await test("Image removal rolls back when storage is full", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    d.querySelector("#edit-themes").click();
    const wrapper = [...d.querySelectorAll(".clue-picture")].find(element => !element.querySelector(".picture-preview").hidden);
    const imageSnapshot = `JSON.stringify(state.themes.map(theme => theme.categories.map(category =>
      category.clues.map(({ image, imageAlt, imageCredit, imageSource, imageLicenseName, imageLicense }) =>
        ({ image, imageAlt, imageCredit, imageSource, imageLicenseName, imageLicense })))))`;
    const before = w.eval(imageSnapshot);
    w.localStorage.full = true;
    wrapper.querySelector(".picture-remove").click();
    assert(w.eval(imageSnapshot) === before, "Photo or credit lost");
    assert(wrapper.querySelector(".picture-status").textContent.includes("ikke gemmes"), "No image failure message");
  });

  await test("Unsynchronized buzzes work and rejected teams cannot buzz again", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval(`state.soundEnabled = false;
      SSSS_RELAY.RelayClient = class { subscribe() {} publish() { return true; } close() {} };`);
    d.querySelector("#start-game").click();
    w.eval(`state.game.buzzers = true; state.game.hostPhone = true; renderClue(0, 0);
      window.phones = [0, 1].map(teamIndex => ({ teamIndex, client: { publish() { return true; } } }));
      phones.forEach(phone => buzzer.connections.add(phone));
      handleBuzzMessage(phones[0], { type: "buzz", at: null });`);
    await sleep(450);
    assert(w.eval("buzzer.buzzedTeam") === 0, "Unsynchronized buzz ignored");
    d.querySelector("#host-wrong").click();
    await sleep(1100);
    w.eval('handleBuzzMessage(phones[0], { type: "buzz", at: null });');
    await sleep(450);
    assert(w.eval('buzzer.phase === "open" && buzzer.lockedOut.has(0)'), "Rejected team buzzed again");
    w.eval('handleBuzzMessage(phones[1], { type: "buzz", at: null });');
    await sleep(450);
    assert(w.eval("buzzer.buzzedTeam") === 1, "Other team cannot buzz");
    d.querySelector("#host-correct").click();
    await sleep(1100);
    assert(w.eval("state.players[0].score === -100 && state.players[1].score === 100"), "Scores incorrect");
    d.querySelector("#undo-score").click();
    assert(w.eval("state.players.every(player => player.score === 0)"), "Undo did not restore both teams");
  });

  await test("Mobile controls have a reserved footer and category words fit", async () => {
    for (const width of [320, 390, 760]) {
      const frame = await fixture(html, null, width), w = frame.contentWindow, d = frame.contentDocument;
      w.scrollTo(0, d.documentElement.scrollHeight);
      await sleep(50);
      const footer = d.querySelector(".corner-controls").getBoundingClientRect();
      assert(d.querySelector("#start-game").getBoundingClientRect().bottom <= footer.top, "Footer overlaps Start");
      assert(d.documentElement.scrollWidth <= w.innerWidth, "Page overflows horizontally");
      d.querySelector("#start-game").click();
      const category = d.querySelector(".category"), rect = category.getBoundingClientRect();
      const text = d.createRange();
      text.selectNodeContents(category);
      assert(text.getBoundingClientRect().height < 30, "Category word split into multiple lines");
      assert(rect.width >= 140, "Category column too narrow");
      assert(!d.querySelector("#board-scroll-hint").hidden, "Missing horizontal scroll hint");
    }
  });

  await test("Both quizzes have playable questions, decodable photos and portable credits", async () => {
    const frame = await fixture(html), w = frame.contentWindow;
    assert(w.eval("state.themes.every(isThemePlayable)"), "Built-in quiz is incomplete");
    const quizzes = w.eval("structuredClone(state.themes)");
    for (const quiz of quizzes) {
      assert(quiz.categories.every(category => category.clues.filter(clue => clue.image).length === 1),
        "Expected one photo per category");
      let exported;
      w.showSaveFilePicker = async () => ({ createWritable: async () => ({
        write: async data => { exported = data; }, close: async () => {}
      }) });
      await w.eval("exportQuiz")(quiz);
      const imported = await w.eval("importQuiz")(exported);
      for (let c = 0; c < quiz.categories.length; c++) {
        for (let q = 0; q < 5; q++) {
          const before = quiz.categories[c].clues[q], after = imported.categories[c].clues[q];
          for (const key of ["value", "clue", "answer", "image", "imageCredit", "imageLicense", "imageSource"]) {
            assert(before[key] === after[key], `Import changed ${key}`);
          }
        }
      }
    }
    const malformed = JSON.parse(JSON.stringify({
      format: "ssss-quiz", version: 2, quiz: quizzes[0]
    }));
    const photo = malformed.quiz.categories.flatMap(category => category.clues).find(clue => clue.image);
    photo.imageSource = "javascript:alert(1)";
    let rejected = false;
    try { w.eval("parseQuizFile")(JSON.stringify(malformed)); } catch (error) { rejected = true; }
    assert(rejected, "Unsafe photo credit accepted");
  });

  await test("Manual scoring, timeout, final wagers and undo work", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#start-game").click();
    w.eval("state.game.skaalClues = []");
    d.querySelector(".clue-button").click();
    d.querySelector('.manual-team[data-team="0"]').click();
    d.querySelector("#reveal-answer").click();
    d.querySelector("#buzz-correct").click();
    await sleep(1100);
    assert(w.eval("state.players[0].score") === 100, "Correct answer not scored");
    d.querySelector("#undo-score").click();
    assert(w.eval("state.players[0].score") === 0, "Undo failed");
    assert(!d.querySelector(".clue-button").disabled, "Undo did not reopen tile");
    d.querySelector(".clue-button").click();
    w.eval("window.realNow = Date.now; Date.now = () => realNow() + 120000");
    await sleep(350);
    assert(!d.querySelector("#clue-timeout").hidden, "Timer did not expire");
    assert(!d.querySelector("#answer").hidden, "Timeout did not reveal answer");
    d.querySelector("#timeout-back").click();
    w.eval("Date.now = realNow; state.players[0].score = 500; state.players[1].score = -100");
    d.querySelector("#finish-game").click();
    d.querySelector("#start-final").click();
    const wager = d.querySelector('.final-wager[data-player="0"]');
    wager.value = "600";
    assert(!d.querySelector("#final-form").checkValidity(), "Excessive wager accepted");
    wager.value = "200";
    wager.dispatchEvent(new w.Event("input", { bubbles: true }));
    assert(d.querySelector('.final-wager[data-player="1"]').max === "0", "Negative score allows positive wager");
    d.querySelector("#final-form").requestSubmit();
    d.querySelector('.final-result[data-player="0"][data-result="correct"]').click();
    assert(d.querySelector("#calculate-final").disabled, "Final can finish before all teams judged");
    d.querySelector('.final-result[data-player="1"][data-result="wrong"]').click();
    d.querySelector("#final-form").requestSubmit();
    assert(w.eval("state.players[0].score === 700 && state.players[1].score === -100"), "Final scores incorrect");
    d.querySelector("#undo-final").click();
    assert(w.eval("state.players[0].score === 500 && state.players[1].score === -100"), "Final undo failed");
  });

  await test("Full board completes and enters final without losing scores", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#start-game").click();
    w.eval("state.game.skaalClues = []");
    for (let index = 0; index < 25; index++) {
      d.querySelector(".clue-button:not(:disabled)").click();
      d.querySelector("#pass-clue").click();
    }
    assert(w.eval("state.game.usedClues.length") === 25, "Not all clues marked played");
    assert(!!d.querySelector("#final-form"), "Final did not start after last clue");
    assert(w.eval("state.players.every(player => player.score === 0)"), "Passing changed score");
  });

  await test("Photo upload conversion rejects wrong formats and preserves final images", async () => {
    const frame = await fixture(html), w = frame.contentWindow, d = frame.contentDocument;
    const canvas = d.createElement("canvas");
    canvas.width = 64; canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 64, 32);
    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const converted = await w.eval("prepareQuizImage")(new w.File([png], "test.png", { type: "image/png" }));
    assert(w.eval("isQuizImage")(converted), "Uploaded PNG not converted to valid JPEG");
    let rejected = false;
    try {
      await w.eval("prepareQuizImage")(new w.File(["text"], "wrong.txt", { type: "text/plain" }));
    } catch (error) { rejected = true; }
    assert(rejected, "Unsupported image format accepted");
    w.eval("state.game = { activePlayer: 0, usedClues: [], skaalClues: [], final: { phase: 'question', entries: state.players.map(() => ({ wager: '0', result: '' })) } }");
    w.eval("getTheme().finalClue").image = converted;
    w.eval("renderFinal()");
    assert(d.querySelector(".clue-image").src === converted, "Final image not shown");
  });

  await test("Two phones and quizmaster exchange actions, recordings and scores", async () => {
    window.relayClients = [];
    const phoneHtml = localRelay(await read("buzz.html"));
    const [game, first, second, host] = await Promise.all([
      fixture(localRelay(html)), fixture(phoneHtml), fixture(phoneHtml), fixture(phoneHtml)
    ]);
    const w = game.contentWindow, d = game.contentDocument;
    w.eval("state.soundEnabled = false");
    d.querySelector("#use-buzzers").click();
    d.querySelector("#use-host-phone").click();
    d.querySelector("#start-game").click();
    await sleep(100);
    const code = d.querySelector("#buzz-code").textContent;
    for (const phone of [first, second, host]) {
      phone.contentDocument.querySelector("#join-code").value = code;
      phone.contentDocument.querySelector("#join-form").requestSubmit();
    }
    await waitFor(() => [first, second, host].every(phone =>
      phone.contentDocument.querySelector(".buzz-team-choice")), "Phones did not discover game");
    first.contentDocument.querySelectorAll(".buzz-team-choice")[0].click();
    second.contentDocument.querySelectorAll(".buzz-team-choice")[1].click();
    host.contentDocument.querySelector("#host-join").click();
    await waitFor(() => !host.contentDocument.querySelector("#host-view").hidden, "Quizmaster not connected");
    assert(!host.contentDocument.querySelector("#host-view").hidden, "Quizmaster not connected");
    const p = first.contentWindow;
    p.mockRecording = recordingBlob();
    Object.defineProperty(p.navigator, "mediaDevices", { value: {
      getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] })
    } });
    p.MediaRecorder = class {
      constructor() { this.state = "inactive"; this.mimeType = "audio/wav"; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: p.mockRecording });
        this.onstop();
      }
    };
    await p.eval("recordSound()");
    await p.eval("recordSound()");
    await waitFor(() => p.eval("recordingConfirmed"), "Recorded sound was not decoded and acknowledged");
    assert(p.eval("recordingConfirmed"), "Recorded sound was not decoded and acknowledged");
    assert(w.eval("buzzer.sounds.get(0).duration") > 0, "Host has no decoded recording");
    d.querySelector("#close-buzz").click();
    w.eval("state.game.skaalClues = []");
    await waitFor(() => host.contentDocument.querySelector(".host-category .host-action"), "Remote board controls missing");
    host.contentDocument.querySelector(".host-category .host-action").click();
    await waitFor(() => first.contentDocument.querySelector("#buzz-recording").classList.contains("is-compact"),
      "Recording control not compact after start");
    await waitFor(() => !first.contentDocument.querySelector("#buzz-button").disabled, "Phone buzzer did not open");
    assert(first.contentDocument.querySelector("#buzz-recording").classList.contains("is-compact"),
      "Recording control not compact after start");
    first.contentDocument.querySelector("#buzz-button").click();
    await waitFor(() => w.eval("buzzer.buzzedTeam") === 0, "First phone did not win buzz");
    assert(w.eval("buzzer.buzzedTeam") === 0, "First phone did not win buzz");
    const action = text => [...host.contentDocument.querySelectorAll(".host-action")]
      .find(button => button.textContent.toLowerCase().includes(text));
    await waitFor(() => action("forkert"), "Wrong-answer control missing");
    action("forkert").click();
    await waitFor(() => !second.contentDocument.querySelector("#buzz-button").disabled, "Other team cannot buzz");
    assert(first.contentDocument.querySelector("#buzz-button").disabled, "Wrong team not locked");
    assert(!second.contentDocument.querySelector("#buzz-button").disabled, "Other team cannot buzz");
    second.contentDocument.querySelector("#buzz-button").click();
    await waitFor(() => w.eval("buzzer.buzzedTeam") === 1, "Second phone did not win buzz");
    await waitFor(() => action("rigtigt"), "Correct-answer control missing");
    action("rigtigt").click();
    await waitFor(() => d.querySelector("#finish-game"), "Game did not return to board");
    assert(w.eval("state.players[0].score === -100 && state.players[1].score === 100"), "Remote scores incorrect");
    d.querySelector("#finish-game").click();
    d.querySelector("#end-game").click();
    d.querySelector("#confirm-end-game").click();
    await sleep(500);
    assert([first, second, host].every(phone => !phone.contentDocument.querySelector("#ended-view").hidden),
      "Phones did not receive game end");
    delete window.relayClients;
  });

  window.releaseResults = results;
  window.releaseDone = true;
}

run().catch(error => {
  document.querySelector("#results").textContent = String(error);
  window.releaseError = String(error);
  window.releaseDone = true;
  fixtures.splice(0).forEach(frame => frame.remove());
});
